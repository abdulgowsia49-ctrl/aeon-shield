/*
 * Project Aeon-Shield — AF_XDP Dual-Path Ingress Header
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Dual-path AF_XDP ingress: DRV_MODE primary, SKB_MODE shadow.
 * Provides zero-copy frame reception for IEC 61850-9-2 SV traffic.
 */

#ifndef AEONSHIELD_AF_XDP_INGRESS_H
#define AEONSHIELD_AF_XDP_INGRESS_H

#include <stdint.h>
#include <stdbool.h>
#include <linux/if_xdp.h>
#include <xdp/xsk.h>

#ifdef __cplusplus
extern "C" {
#endif

/* ---------- Configuration Constants ---------- */

#define AXDP_NUM_FRAMES        4096
#define AXDP_FRAME_SIZE        XSK_UMEM__DEFAULT_FRAME_SIZE  /* 4096 */
#define AXDP_UMEM_SIZE         (AXDP_NUM_FRAMES * AXDP_FRAME_SIZE)
#define AXDP_BATCH_SIZE        64
#define AXDP_FILL_THRESHOLD    (AXDP_BATCH_SIZE * 2)
#define AXDP_INVALID_UMEM_ADDR UINT64_MAX

/* ---------- Mode Enumeration ---------- */

typedef enum {
    AXDP_MODE_DRV   = 0,   /* XDP_FLAGS_DRV_MODE — NIC-offloaded primary path  */
    AXDP_MODE_SKB   = 1,   /* XDP_FLAGS_SKB_MODE — generic shadow/fallback     */
} axdp_mode_t;

/* ---------- Per-Socket Context ---------- */

typedef struct axdp_umem_info {
    struct xsk_umem        *umem;
    void                   *buffer;          /* mmap'd UMEM region           */
    struct xsk_ring_prod    fill_ring;
    struct xsk_ring_cons    comp_ring;
    uint64_t                frame_stack[AXDP_NUM_FRAMES];
    uint32_t                frame_stack_top;
} axdp_umem_info_t;

typedef struct axdp_socket_ctx {
    struct xsk_socket      *xsk;
    struct xsk_ring_cons    rx_ring;
    struct xsk_ring_prod    tx_ring;
    axdp_umem_info_t        umem_info;
    axdp_mode_t             mode;
    int                     ifindex;
    uint32_t                queue_id;
    uint64_t                rx_packets;
    uint64_t                rx_bytes;
    uint64_t                rx_drops;
} axdp_socket_ctx_t;

/* ---------- Dual-Path Ingress Context ---------- */

typedef void (*axdp_frame_handler_t)(const uint8_t *frame, uint32_t len,
                                     axdp_mode_t mode, void *user_ctx);

typedef struct axdp_ingress_ctx {
    axdp_socket_ctx_t       primary;         /* DRV_MODE fast path           */
    axdp_socket_ctx_t       shadow;          /* SKB_MODE fallback            */
    bool                    shadow_active;
    int                     bpf_prog_fd;     /* Attached XDP BPF program fd  */
    axdp_frame_handler_t    handler;
    void                   *handler_ctx;
    volatile bool           running;
} axdp_ingress_ctx_t;

/* ---------- Public API ---------- */

/**
 * Initialize dual-path AF_XDP ingress on the given interface.
 * Attempts DRV_MODE first; if unavailable, both paths fall back to SKB_MODE.
 *
 * @param ctx           Pointer to ingress context (caller-allocated).
 * @param ifname        Network interface name (e.g. "eth0").
 * @param queue_id      Hardware RX queue index.
 * @param bpf_prog_fd   File descriptor of a loaded XDP/BPF program, or -1.
 * @param handler       Callback invoked for each received frame.
 * @param user_ctx      Opaque pointer forwarded to handler.
 * @return 0 on success, negative errno on failure.
 */
int axdp_ingress_init(axdp_ingress_ctx_t *ctx,
                      const char *ifname,
                      uint32_t queue_id,
                      int bpf_prog_fd,
                      axdp_frame_handler_t handler,
                      void *user_ctx);

/**
 * Enter the receive poll loop. Blocks until axdp_ingress_stop() is called.
 * Dispatches frames to the registered handler from both primary and shadow.
 */
int axdp_ingress_run(axdp_ingress_ctx_t *ctx);

/**
 * Signal the poll loop to terminate.
 */
void axdp_ingress_stop(axdp_ingress_ctx_t *ctx);

/**
 * Tear down sockets, UMEM, and detach BPF program.
 */
void axdp_ingress_destroy(axdp_ingress_ctx_t *ctx);

/**
 * Retrieve per-path statistics.
 */
void axdp_ingress_stats(const axdp_ingress_ctx_t *ctx,
                        uint64_t *primary_rx, uint64_t *primary_bytes,
                        uint64_t *shadow_rx,  uint64_t *shadow_bytes);

#ifdef __cplusplus
}
#endif

#endif /* AEONSHIELD_AF_XDP_INGRESS_H */
