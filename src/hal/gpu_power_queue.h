/*
 * Project Aeon-Shield — Lock-Free SPMC GPU Power Queue Header
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

#ifndef AEONSHIELD_GPU_POWER_QUEUE_H
#define AEONSHIELD_GPU_POWER_QUEUE_H

#include <stdint.h>
#include <stdbool.h>
#include <stdatomic.h>

#ifdef __cplusplus
extern "C" {
#endif

#define GPU_QUEUE_CAPACITY   256
#define GPU_MAX_DEVICES      8

/* ---------- Command Types ---------- */

typedef enum {
    GPU_CMD_SET_POWER_LIMIT = 0,
    GPU_CMD_SET_CLOCK_LIMIT = 1,
    GPU_CMD_RESET_DEFAULTS  = 2,
    GPU_CMD_READ_TELEMETRY  = 3,
} gpu_cmd_type_t;

/* ---------- Command Payload ---------- */

typedef struct gpu_cmd {
    gpu_cmd_type_t  type;
    uint32_t        device_idx;
    uint32_t        value;          /* watts for power, MHz for clock  */
    uint64_t        timestamp_ns;
    uint32_t        sequence;
} gpu_cmd_t;

/* ---------- Telemetry ---------- */

typedef struct gpu_telemetry {
    uint32_t  device_idx;
    double    power_w;
    double    temp_c;
    uint32_t  clock_mhz;
    uint32_t  power_limit_w;
    double    utilization_pct;
    uint64_t  timestamp_ns;
} gpu_telemetry_t;

/* ---------- Lock-Free SPMC Ring ---------- */

typedef struct gpu_power_queue {
    gpu_cmd_t          slots[GPU_QUEUE_CAPACITY];
    _Atomic uint64_t   head;     /* Producer write pointer           */
    _Atomic uint64_t   tail;     /* Consumer read pointer            */
    uint32_t           capacity;
} gpu_power_queue_t;

/* ---------- Worker Context ---------- */

typedef struct gpu_worker_ctx {
    gpu_power_queue_t  *queue;
    gpu_telemetry_t     telemetry[GPU_MAX_DEVICES];
    uint32_t            num_devices;
    volatile bool       running;
    uint64_t            cmds_processed;
    uint64_t            cmds_failed;
} gpu_worker_ctx_t;

/* ---------- Queue API ---------- */

void   gpu_queue_init(gpu_power_queue_t *q);
bool   gpu_queue_push(gpu_power_queue_t *q, const gpu_cmd_t *cmd);
bool   gpu_queue_pop(gpu_power_queue_t *q, gpu_cmd_t *cmd);
bool   gpu_queue_is_empty(const gpu_power_queue_t *q);
size_t gpu_queue_size(const gpu_power_queue_t *q);

/* ---------- Worker API ---------- */

int    gpu_worker_init(gpu_worker_ctx_t *ctx, gpu_power_queue_t *queue);
int    gpu_worker_run(gpu_worker_ctx_t *ctx);
void   gpu_worker_stop(gpu_worker_ctx_t *ctx);
void   gpu_worker_destroy(gpu_worker_ctx_t *ctx);
void   gpu_worker_get_telemetry(const gpu_worker_ctx_t *ctx, uint32_t dev_idx,
                                gpu_telemetry_t *out);

#ifdef __cplusplus
}
#endif

#endif /* AEONSHIELD_GPU_POWER_QUEUE_H */
