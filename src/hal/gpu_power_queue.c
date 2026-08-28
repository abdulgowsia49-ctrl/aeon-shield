/*
 * Project Aeon-Shield — Lock-Free SPMC GPU Power Queue Implementation
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Atomic CAS-based single-producer, multiple-consumer ring buffer
 * for dispatching GPU power management commands via NVML.
 */

#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <sched.h>

#include "gpu_power_queue.h"

/* Stub NVML declarations for compilation without the full NVML SDK.
 * On a real system, link against -lnvidia-ml and include <nvml.h>. */
#ifndef NVML_INCLUDED
typedef void* nvmlDevice_t;
typedef int   nvmlReturn_t;
#define NVML_SUCCESS 0

static inline nvmlReturn_t nvmlInit_v2(void) { return NVML_SUCCESS; }
static inline nvmlReturn_t nvmlShutdown(void) { return NVML_SUCCESS; }
static inline nvmlReturn_t nvmlDeviceGetCount_v2(unsigned int *cnt) { *cnt = 0; return NVML_SUCCESS; }
static inline nvmlReturn_t nvmlDeviceGetHandleByIndex_v2(unsigned int i, nvmlDevice_t *d) { (void)i; *d = NULL; return NVML_SUCCESS; }
static inline nvmlReturn_t nvmlDeviceSetPowerManagementLimit(nvmlDevice_t d, unsigned int mw) { (void)d; (void)mw; return NVML_SUCCESS; }
static inline nvmlReturn_t nvmlDeviceGetPowerUsage(nvmlDevice_t d, unsigned int *mw) { (void)d; *mw = 0; return NVML_SUCCESS; }
static inline nvmlReturn_t nvmlDeviceGetTemperature(nvmlDevice_t d, int s, unsigned int *t) { (void)d; (void)s; *t = 40; return NVML_SUCCESS; }
static inline nvmlReturn_t nvmlDeviceGetClockInfo(nvmlDevice_t d, int t, unsigned int *c) { (void)d; (void)t; *c = 1500; return NVML_SUCCESS; }
static inline nvmlReturn_t nvmlDeviceGetPowerManagementLimit(nvmlDevice_t d, unsigned int *mw) { (void)d; *mw = 300000; return NVML_SUCCESS; }
static inline nvmlReturn_t nvmlDeviceGetUtilizationRates(nvmlDevice_t d, void *u) { (void)d; (void)u; return NVML_SUCCESS; }
#endif

/* ================================================================
 *  Lock-Free Ring Buffer
 * ================================================================ */

void gpu_queue_init(gpu_power_queue_t *q)
{
    memset(q->slots, 0, sizeof(q->slots));
    atomic_store(&q->head, 0);
    atomic_store(&q->tail, 0);
    q->capacity = GPU_QUEUE_CAPACITY;
}

bool gpu_queue_push(gpu_power_queue_t *q, const gpu_cmd_t *cmd)
{
    uint64_t head = atomic_load_explicit(&q->head, memory_order_relaxed);
    uint64_t tail = atomic_load_explicit(&q->tail, memory_order_acquire);

    if (head - tail >= q->capacity)
        return false;  /* Queue full */

    q->slots[head % q->capacity] = *cmd;
    atomic_store_explicit(&q->head, head + 1, memory_order_release);
    return true;
}

bool gpu_queue_pop(gpu_power_queue_t *q, gpu_cmd_t *cmd)
{
    uint64_t tail, head;

    do {
        tail = atomic_load_explicit(&q->tail, memory_order_relaxed);
        head = atomic_load_explicit(&q->head, memory_order_acquire);

        if (tail >= head)
            return false;  /* Queue empty */

        *cmd = q->slots[tail % q->capacity];
    } while (!atomic_compare_exchange_weak_explicit(
                &q->tail, &tail, tail + 1,
                memory_order_release, memory_order_relaxed));

    return true;
}

bool gpu_queue_is_empty(const gpu_power_queue_t *q)
{
    uint64_t tail = atomic_load_explicit(&q->tail, memory_order_acquire);
    uint64_t head = atomic_load_explicit(&q->head, memory_order_acquire);
    return tail >= head;
}

size_t gpu_queue_size(const gpu_power_queue_t *q)
{
    uint64_t tail = atomic_load_explicit(&q->tail, memory_order_acquire);
    uint64_t head = atomic_load_explicit(&q->head, memory_order_acquire);
    return (head >= tail) ? (size_t)(head - tail) : 0;
}

/* ================================================================
 *  NVML Device Handles (module-private)
 * ================================================================ */

static nvmlDevice_t g_devices[GPU_MAX_DEVICES];
static uint32_t     g_num_devices = 0;
static bool         g_nvml_initialized = false;

static int nvml_init_devices(uint32_t *num)
{
    nvmlReturn_t ret = nvmlInit_v2();
    if (ret != NVML_SUCCESS) {
        fprintf(stderr, "[aeon-gpu] NVML init failed (code %d)\n", ret);
        *num = 0;
        return -1;
    }

    unsigned int count = 0;
    ret = nvmlDeviceGetCount_v2(&count);
    if (ret != NVML_SUCCESS || count == 0) {
        fprintf(stderr, "[aeon-gpu] No NVIDIA GPUs found\n");
        nvmlShutdown();
        *num = 0;
        return -1;
    }

    if (count > GPU_MAX_DEVICES)
        count = GPU_MAX_DEVICES;

    for (unsigned int i = 0; i < count; i++) {
        ret = nvmlDeviceGetHandleByIndex_v2(i, &g_devices[i]);
        if (ret != NVML_SUCCESS) {
            fprintf(stderr, "[aeon-gpu] Failed to get handle for GPU %u\n", i);
            g_devices[i] = NULL;
        }
    }

    g_num_devices = count;
    g_nvml_initialized = true;
    *num = count;

    fprintf(stderr, "[aeon-gpu] Initialized %u GPU device(s)\n", count);
    return 0;
}

/* ================================================================
 *  Command Dispatch
 * ================================================================ */

static uint64_t get_time_ns(void)
{
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000000000ULL + (uint64_t)ts.tv_nsec;
}

static int dispatch_cmd(gpu_worker_ctx_t *ctx, const gpu_cmd_t *cmd)
{
    if (cmd->device_idx >= g_num_devices)
        return -1;

    nvmlDevice_t dev = g_devices[cmd->device_idx];
    nvmlReturn_t ret;

    switch (cmd->type) {
    case GPU_CMD_SET_POWER_LIMIT:
        ret = nvmlDeviceSetPowerManagementLimit(dev, cmd->value * 1000);
        if (ret != NVML_SUCCESS) {
            fprintf(stderr, "[aeon-gpu] Set power limit failed GPU%u: %u mW\n",
                    cmd->device_idx, cmd->value * 1000);
            return -1;
        }
        fprintf(stderr, "[aeon-gpu] GPU%u power limit → %u W\n",
                cmd->device_idx, cmd->value);
        break;

    case GPU_CMD_RESET_DEFAULTS: {
        unsigned int default_limit;
        nvmlDeviceGetPowerManagementLimit(dev, &default_limit);
        nvmlDeviceSetPowerManagementLimit(dev, default_limit);
        break;
    }

    case GPU_CMD_READ_TELEMETRY:
        /* Telemetry is read every tick anyway */
        break;

    default:
        return -1;
    }

    return 0;
}

static void read_gpu_telemetry(gpu_worker_ctx_t *ctx)
{
    for (uint32_t i = 0; i < g_num_devices; i++) {
        nvmlDevice_t dev = g_devices[i];
        gpu_telemetry_t *t = &ctx->telemetry[i];
        unsigned int val;

        t->device_idx = i;
        t->timestamp_ns = get_time_ns();

        if (nvmlDeviceGetPowerUsage(dev, &val) == NVML_SUCCESS)
            t->power_w = (double)val / 1000.0;

        if (nvmlDeviceGetTemperature(dev, 0, &val) == NVML_SUCCESS)
            t->temp_c = (double)val;

        if (nvmlDeviceGetClockInfo(dev, 0, &val) == NVML_SUCCESS)
            t->clock_mhz = val;

        if (nvmlDeviceGetPowerManagementLimit(dev, &val) == NVML_SUCCESS)
            t->power_limit_w = val / 1000;
    }
}

/* ================================================================
 *  Worker Thread Entry Point
 * ================================================================ */

int gpu_worker_init(gpu_worker_ctx_t *ctx, gpu_power_queue_t *queue)
{
    memset(ctx, 0, sizeof(*ctx));
    ctx->queue   = queue;
    ctx->running = false;

    return nvml_init_devices(&ctx->num_devices);
}

int gpu_worker_run(gpu_worker_ctx_t *ctx)
{
    ctx->running = true;

    while (ctx->running) {
        /* Drain all pending commands */
        gpu_cmd_t cmd;
        while (gpu_queue_pop(ctx->queue, &cmd)) {
            if (dispatch_cmd(ctx, &cmd) == 0)
                ctx->cmds_processed++;
            else
                ctx->cmds_failed++;
        }

        /* Periodic telemetry read */
        read_gpu_telemetry(ctx);

        /* Yield to avoid busy-spinning */
        usleep(10000); /* 10ms */
    }

    return 0;
}

void gpu_worker_stop(gpu_worker_ctx_t *ctx)
{
    ctx->running = false;
}

void gpu_worker_destroy(gpu_worker_ctx_t *ctx)
{
    gpu_worker_stop(ctx);
    if (g_nvml_initialized) {
        nvmlShutdown();
        g_nvml_initialized = false;
    }
}

void gpu_worker_get_telemetry(const gpu_worker_ctx_t *ctx, uint32_t dev_idx,
                              gpu_telemetry_t *out)
{
    if (dev_idx < ctx->num_devices)
        *out = ctx->telemetry[dev_idx];
}
