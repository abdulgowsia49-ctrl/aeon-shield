/*
 * Project Aeon-Shield — AF_XDP Dual-Path Ingress Implementation
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Dual-path AF_XDP ingress engine: DRV_MODE primary + SKB_MODE shadow.
 * Zero-copy frame reception with UMEM ring management and poll loop.
 */

#define _GNU_SOURCE
#include <errno.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <net/if.h>
#include <sys/mman.h>
#include <sys/resource.h>

#include "af_xdp_ingress.h"

/* ================================================================
 *  UMEM Helpers
 * ================================================================ */

static uint64_t umem_alloc_frame(axdp_umem_info_t *ui)
{
    if (ui->frame_stack_top == 0)
        return AXDP_INVALID_UMEM_ADDR;
    return ui->frame_stack[--ui->frame_stack_top];
}

static void umem_free_frame(axdp_umem_info_t *ui, uint64_t addr)
{
    if (ui->frame_stack_top < AXDP_NUM_FRAMES)
        ui->frame_stack[ui->frame_stack_top++] = addr;
}

static int umem_create(axdp_umem_info_t *ui)
{
    struct xsk_umem_config cfg = {
        .fill_size      = XSK_RING_PROD__DEFAULT_NUM_DESCS,
        .comp_size      = XSK_RING_CONS__DEFAULT_NUM_DESCS,
        .frame_size     = AXDP_FRAME_SIZE,
        .frame_headroom = XSK_UMEM__DEFAULT_FRAME_HEADROOM,
        .flags          = 0,
    };

    ui->buffer = mmap(NULL, AXDP_UMEM_SIZE,
                      PROT_READ | PROT_WRITE,
                      MAP_PRIVATE | MAP_ANONYMOUS | MAP_HUGETLB, -1, 0);
    if (ui->buffer == MAP_FAILED) {
        /* Fall back to normal pages if huge pages unavailable */
        ui->buffer = mmap(NULL, AXDP_UMEM_SIZE,
                          PROT_READ | PROT_WRITE,
                          MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        if (ui->buffer == MAP_FAILED)
            return -errno;
    }

    int ret = xsk_umem__create(&ui->umem, ui->buffer, AXDP_UMEM_SIZE,
                               &ui->fill_ring, &ui->comp_ring, &cfg);
    if (ret) {
        munmap(ui->buffer, AXDP_UMEM_SIZE);
        return ret;
    }

    /* Initialize the frame address stack */
    for (uint32_t i = 0; i < AXDP_NUM_FRAMES; i++)
        ui->frame_stack[i] = (uint64_t)i * AXDP_FRAME_SIZE;
    ui->frame_stack_top = AXDP_NUM_FRAMES;

    return 0;
}

static void umem_destroy(axdp_umem_info_t *ui)
{
    if (ui->umem) {
        xsk_umem__delete(ui->umem);
        ui->umem = NULL;
    }
    if (ui->buffer) {
        munmap(ui->buffer, AXDP_UMEM_SIZE);
        ui->buffer = NULL;
    }
}

/* ================================================================
 *  Socket Setup
 * ================================================================ */

static int socket_create(axdp_socket_ctx_t *sc, const char *ifname,
                         axdp_mode_t mode, int bpf_prog_fd)
{
    int ret;
    sc->mode    = mode;
    sc->ifindex = (int)if_nametoindex(ifname);
    if (sc->ifindex == 0)
        return -ENODEV;

    /* Create UMEM */
    ret = umem_create(&sc->umem_info);
    if (ret)
        return ret;

    /* Populate the FILL ring so the kernel can place incoming frames */
    uint32_t idx = 0;
    ret = xsk_ring_prod__reserve(&sc->umem_info.fill_ring, AXDP_NUM_FRAMES, &idx);
    if (ret != AXDP_NUM_FRAMES) {
        umem_destroy(&sc->umem_info);
        return -ENOMEM;
    }
    for (uint32_t i = 0; i < AXDP_NUM_FRAMES; i++) {
        *xsk_ring_prod__fill_addr(&sc->umem_info.fill_ring, idx + i) =
            umem_alloc_frame(&sc->umem_info);
    }
    xsk_ring_prod__submit(&sc->umem_info.fill_ring, AXDP_NUM_FRAMES);

    /* Configure socket */
    struct xsk_socket_config xsk_cfg = {
        .rx_size       = XSK_RING_CONS__DEFAULT_NUM_DESCS,
        .tx_size       = XSK_RING_PROD__DEFAULT_NUM_DESCS,
        .libbpf_flags  = (bpf_prog_fd >= 0) ? XSK_LIBBPF_FLAGS__INHIBIT_PROG_LOAD : 0,
        .xdp_flags     = (mode == AXDP_MODE_DRV) ? XDP_FLAGS_DRV_MODE : XDP_FLAGS_SKB_MODE,
        .bind_flags    = XDP_USE_NEED_WAKEUP,
    };

    ret = xsk_socket__create(&sc->xsk, ifname, sc->queue_id,
                             sc->umem_info.umem,
                             &sc->rx_ring, &sc->tx_ring, &xsk_cfg);
    if (ret) {
        umem_destroy(&sc->umem_info);
        return ret;
    }

    sc->rx_packets = 0;
    sc->rx_bytes   = 0;
    sc->rx_drops   = 0;

    return 0;
}

static void socket_destroy(axdp_socket_ctx_t *sc)
{
    if (sc->xsk) {
        xsk_socket__delete(sc->xsk);
        sc->xsk = NULL;
    }
    umem_destroy(&sc->umem_info);
}

/* ================================================================
 *  Fill Ring Replenishment
 * ================================================================ */

static void refill_fill_ring(axdp_socket_ctx_t *sc)
{
    /* Reclaim completed TX/consumed frames */
    uint32_t idx_comp = 0;
    unsigned int n = xsk_ring_cons__peek(&sc->umem_info.comp_ring,
                                         AXDP_BATCH_SIZE, &idx_comp);
    for (uint32_t i = 0; i < n; i++) {
        uint64_t addr = *xsk_ring_cons__comp_addr(&sc->umem_info.comp_ring,
                                                   idx_comp + i);
        umem_free_frame(&sc->umem_info, addr);
    }
    if (n > 0)
        xsk_ring_cons__release(&sc->umem_info.comp_ring, n);

    /* Refill the FILL ring */
    uint32_t free_slots = xsk_prod_nb_free(&sc->umem_info.fill_ring,
                                            AXDP_FILL_THRESHOLD);
    if (free_slots < AXDP_FILL_THRESHOLD)
        return;

    uint32_t idx_fill = 0;
    unsigned int reserved = xsk_ring_prod__reserve(&sc->umem_info.fill_ring,
                                                    free_slots, &idx_fill);
    for (uint32_t i = 0; i < reserved; i++) {
        uint64_t addr = umem_alloc_frame(&sc->umem_info);
        if (addr == AXDP_INVALID_UMEM_ADDR)
            break;
        *xsk_ring_prod__fill_addr(&sc->umem_info.fill_ring, idx_fill + i) = addr;
    }
    xsk_ring_prod__submit(&sc->umem_info.fill_ring, reserved);
}

/* ================================================================
 *  Receive Batch from One Socket
 * ================================================================ */

static int drain_rx(axdp_socket_ctx_t *sc, axdp_frame_handler_t handler,
                    void *user_ctx)
{
    uint32_t idx_rx = 0;
    unsigned int rcvd = xsk_ring_cons__peek(&sc->rx_ring,
                                            AXDP_BATCH_SIZE, &idx_rx);
    if (rcvd == 0)
        return 0;

    for (uint32_t i = 0; i < rcvd; i++) {
        const struct xdp_desc *desc = xsk_ring_cons__rx_desc(&sc->rx_ring,
                                                              idx_rx + i);
        uint64_t addr = desc->addr;
        uint32_t len  = desc->len;

        const uint8_t *frame = (const uint8_t *)sc->umem_info.buffer +
                               xsk_umem__extract_addr(addr);

        handler(frame, len, sc->mode, user_ctx);

        sc->rx_packets++;
        sc->rx_bytes += len;

        umem_free_frame(&sc->umem_info, xsk_umem__extract_addr(addr));
    }
    xsk_ring_cons__release(&sc->rx_ring, rcvd);

    refill_fill_ring(sc);
    return (int)rcvd;
}

/* ================================================================
 *  Public API
 * ================================================================ */

int axdp_ingress_init(axdp_ingress_ctx_t *ctx, const char *ifname,
                      uint32_t queue_id, int bpf_prog_fd,
                      axdp_frame_handler_t handler, void *user_ctx)
{
    memset(ctx, 0, sizeof(*ctx));
    ctx->handler     = handler;
    ctx->handler_ctx = user_ctx;
    ctx->bpf_prog_fd = bpf_prog_fd;
    ctx->running     = false;

    ctx->primary.queue_id = queue_id;
    ctx->shadow.queue_id  = queue_id;

    /* Attempt DRV_MODE primary path */
    int ret = socket_create(&ctx->primary, ifname, AXDP_MODE_DRV, bpf_prog_fd);
    if (ret) {
        fprintf(stderr, "[aeon-xdp] DRV_MODE unavailable (%s), falling back to SKB_MODE\n",
                strerror(-ret));
        ret = socket_create(&ctx->primary, ifname, AXDP_MODE_SKB, bpf_prog_fd);
        if (ret)
            return ret;
    }

    /* Shadow path always uses SKB_MODE */
    ret = socket_create(&ctx->shadow, ifname, AXDP_MODE_SKB, -1);
    if (ret) {
        fprintf(stderr, "[aeon-xdp] Shadow socket unavailable (%s), continuing single-path\n",
                strerror(-ret));
        ctx->shadow_active = false;
    } else {
        ctx->shadow_active = true;
    }

    return 0;
}

int axdp_ingress_run(axdp_ingress_ctx_t *ctx)
{
    struct pollfd fds[2];
    int nfds = 1;

    fds[0].fd     = xsk_socket__fd(ctx->primary.xsk);
    fds[0].events = POLLIN;

    if (ctx->shadow_active) {
        fds[1].fd     = xsk_socket__fd(ctx->shadow.xsk);
        fds[1].events = POLLIN;
        nfds = 2;
    }

    ctx->running = true;

    while (ctx->running) {
        int ret = poll(fds, nfds, 100 /* ms */);
        if (ret < 0) {
            if (errno == EINTR)
                continue;
            return -errno;
        }

        /* Primary path */
        if (fds[0].revents & POLLIN)
            drain_rx(&ctx->primary, ctx->handler, ctx->handler_ctx);

        /* Shadow path */
        if (ctx->shadow_active && (fds[1].revents & POLLIN))
            drain_rx(&ctx->shadow, ctx->handler, ctx->handler_ctx);

        /* Wakeup kernel if needed */
        if (xsk_ring_prod__needs_wakeup(&ctx->primary.umem_info.fill_ring))
            (void)recvmsg(xsk_socket__fd(ctx->primary.xsk), NULL, MSG_DONTWAIT);
    }

    return 0;
}

void axdp_ingress_stop(axdp_ingress_ctx_t *ctx)
{
    ctx->running = false;
}

void axdp_ingress_destroy(axdp_ingress_ctx_t *ctx)
{
    axdp_ingress_stop(ctx);
    socket_destroy(&ctx->primary);
    if (ctx->shadow_active)
        socket_destroy(&ctx->shadow);
    if (ctx->bpf_prog_fd >= 0) {
        close(ctx->bpf_prog_fd);
        ctx->bpf_prog_fd = -1;
    }
}

void axdp_ingress_stats(const axdp_ingress_ctx_t *ctx,
                        uint64_t *primary_rx, uint64_t *primary_bytes,
                        uint64_t *shadow_rx,  uint64_t *shadow_bytes)
{
    if (primary_rx)    *primary_rx    = ctx->primary.rx_packets;
    if (primary_bytes) *primary_bytes = ctx->primary.rx_bytes;
    if (shadow_rx)     *shadow_rx     = ctx->shadow.rx_packets;
    if (shadow_bytes)  *shadow_bytes  = ctx->shadow.rx_bytes;
}
