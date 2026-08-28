/*
 * Project Aeon-Shield — AF_PACKET Raw Socket Fallback
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Fallback ingress path when AF_XDP/BPF is unavailable.
 * Uses raw AF_PACKET socket with BPF classic filter for EtherType 0x88BA.
 */

#define _GNU_SOURCE
#include <errno.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <net/if.h>
#include <sys/socket.h>
#include <sys/ioctl.h>
#include <linux/if_packet.h>
#include <linux/if_ether.h>
#include <linux/filter.h>
#include <arpa/inet.h>

#include "iec61850_sv_parser.h"

/* ================================================================
 *  Constants
 * ================================================================ */

#define AFPKT_RX_BUF_SIZE   65536
#define AFPKT_POLL_TIMEOUT  100   /* ms */
#define SV_ETHERTYPE_NET    0xBA88 /* 0x88BA in network byte order */

/* ================================================================
 *  Fallback Context
 * ================================================================ */

typedef void (*afpkt_frame_handler_t)(const uint8_t *frame, uint32_t len,
                                      void *user_ctx);

typedef struct afpkt_ctx {
    int                      sockfd;
    int                      ifindex;
    afpkt_frame_handler_t    handler;
    void                    *handler_ctx;
    sv_auth_ctx_t           *auth;
    volatile int             running;
    uint64_t                 rx_packets;
    uint64_t                 rx_bytes;
    uint64_t                 rx_errors;
    uint8_t                  rx_buf[AFPKT_RX_BUF_SIZE];
} afpkt_ctx_t;

/* ================================================================
 *  Classic BPF Filter for EtherType 0x88BA
 * ================================================================ */

static struct sock_filter sv_bpf_filter[] = {
    /* Load EtherType from offset 12 */
    BPF_STMT(BPF_LD | BPF_H | BPF_ABS, 12),
    /* If EtherType == 0x88BA, accept */
    BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, 0x88BA, 0, 3),
    /* Accept: return full packet length */
    BPF_STMT(BPF_RET | BPF_K, 0xFFFFFFFF),
    /* Check for 802.1Q: EtherType == 0x8100 */
    BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, 0x8100, 0, 1),
    /* Load inner EtherType at offset 16 for VLAN-tagged frames */
    BPF_STMT(BPF_LD | BPF_H | BPF_ABS, 16),
    BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, 0x88BA, 0, 1),
    BPF_STMT(BPF_RET | BPF_K, 0xFFFFFFFF),
    /* Reject */
    BPF_STMT(BPF_RET | BPF_K, 0x00000000),
};

static struct sock_fprog sv_bpf_prog = {
    .len    = sizeof(sv_bpf_filter) / sizeof(sv_bpf_filter[0]),
    .filter = sv_bpf_filter,
};

/* ================================================================
 *  Public API
 * ================================================================ */

int afpkt_init(afpkt_ctx_t *ctx, const char *ifname,
               afpkt_frame_handler_t handler, void *user_ctx,
               sv_auth_ctx_t *auth)
{
    memset(ctx, 0, sizeof(*ctx));
    ctx->handler     = handler;
    ctx->handler_ctx = user_ctx;
    ctx->auth        = auth;
    ctx->running     = 0;

    /* Resolve interface index */
    ctx->ifindex = (int)if_nametoindex(ifname);
    if (ctx->ifindex == 0) {
        fprintf(stderr, "[aeon-afpkt] Interface '%s' not found\n", ifname);
        return -ENODEV;
    }

    /* Create raw packet socket */
    ctx->sockfd = socket(AF_PACKET, SOCK_RAW, htons(ETH_P_ALL));
    if (ctx->sockfd < 0) {
        perror("[aeon-afpkt] socket()");
        return -errno;
    }

    /* Bind to specific interface */
    struct sockaddr_ll sll = {
        .sll_family   = AF_PACKET,
        .sll_protocol = htons(ETH_P_ALL),
        .sll_ifindex  = ctx->ifindex,
    };
    if (bind(ctx->sockfd, (struct sockaddr *)&sll, sizeof(sll)) < 0) {
        perror("[aeon-afpkt] bind()");
        close(ctx->sockfd);
        return -errno;
    }

    /* Attach classic BPF filter for SV EtherType */
    if (setsockopt(ctx->sockfd, SOL_SOCKET, SO_ATTACH_FILTER,
                   &sv_bpf_prog, sizeof(sv_bpf_prog)) < 0) {
        fprintf(stderr, "[aeon-afpkt] Warning: BPF filter attach failed, "
                "receiving all traffic\n");
    }

    /* Enable promiscuous mode on the interface */
    struct ifreq ifr;
    memset(&ifr, 0, sizeof(ifr));
    strncpy(ifr.ifr_name, ifname, IFNAMSIZ - 1);
    if (ioctl(ctx->sockfd, SIOCGIFFLAGS, &ifr) == 0) {
        ifr.ifr_flags |= IFF_PROMISC;
        ioctl(ctx->sockfd, SIOCSIFFLAGS, &ifr);
    }

    /* Increase receive buffer */
    int rcvbuf = 4 * 1024 * 1024;
    setsockopt(ctx->sockfd, SOL_SOCKET, SO_RCVBUF, &rcvbuf, sizeof(rcvbuf));

    return 0;
}

int afpkt_run(afpkt_ctx_t *ctx)
{
    struct pollfd pfd = {
        .fd     = ctx->sockfd,
        .events = POLLIN,
    };

    ctx->running = 1;

    while (ctx->running) {
        int ret = poll(&pfd, 1, AFPKT_POLL_TIMEOUT);
        if (ret < 0) {
            if (errno == EINTR)
                continue;
            return -errno;
        }
        if (ret == 0)
            continue;

        ssize_t n = recv(ctx->sockfd, ctx->rx_buf, AFPKT_RX_BUF_SIZE, 0);
        if (n < 0) {
            if (errno == EINTR || errno == EAGAIN)
                continue;
            ctx->rx_errors++;
            continue;
        }

        if (n < 14) {
            ctx->rx_errors++;
            continue;
        }

        ctx->rx_packets++;
        ctx->rx_bytes += (uint64_t)n;

        /* Optionally verify authentication before dispatch */
        if (ctx->auth && ctx->auth->enabled) {
            sv_apdu_t apdu;
            int parse_ret = sv_parse_frame(ctx->rx_buf, (uint32_t)n,
                                           ctx->auth, &apdu);
            if (parse_ret == -4) {
                /* Authentication failure — drop frame */
                ctx->rx_errors++;
                continue;
            }
        }

        /* Dispatch raw frame to handler */
        ctx->handler(ctx->rx_buf, (uint32_t)n, ctx->handler_ctx);
    }

    return 0;
}

void afpkt_stop(afpkt_ctx_t *ctx)
{
    ctx->running = 0;
}

void afpkt_destroy(afpkt_ctx_t *ctx)
{
    afpkt_stop(ctx);
    if (ctx->sockfd >= 0) {
        close(ctx->sockfd);
        ctx->sockfd = -1;
    }
}

void afpkt_stats(const afpkt_ctx_t *ctx,
                 uint64_t *rx_packets, uint64_t *rx_bytes, uint64_t *rx_errors)
{
    if (rx_packets) *rx_packets = ctx->rx_packets;
    if (rx_bytes)   *rx_bytes   = ctx->rx_bytes;
    if (rx_errors)  *rx_errors  = ctx->rx_errors;
}
