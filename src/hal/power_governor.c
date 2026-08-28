/*
 * Project Aeon-Shield — Unified Multi-Domain Power Governor
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Orchestrates CPU (RAPL), GPU (NVML), and thermal FSM subsystems
 * into a unified power management loop.
 */

#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <pthread.h>

#include "power_governor.h"
#include "rapl_clamp.h"
#include "gpu_power_queue.h"
#include "thermal_state_machine.h"

/* ================================================================
 *  Module-Private State
 * ================================================================ */

static rapl_ctx_t         g_rapl;
static gpu_power_queue_t  g_gpu_queue;
static gpu_worker_ctx_t   g_gpu_worker;
static therm_fsm_ctx_t    g_thermal_fsm;
static pthread_t          g_gpu_thread;

static uint64_t get_ns(void)
{
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000000000ULL + (uint64_t)ts.tv_nsec;
}

/* GPU worker thread entry */
static void *gpu_worker_thread(void *arg)
{
    gpu_worker_ctx_t *ctx = (gpu_worker_ctx_t *)arg;
    gpu_worker_run(ctx);
    return NULL;
}

/* ================================================================
 *  Initialization
 * ================================================================ */

int pwr_governor_init(pwr_governor_ctx_t *ctx, const pwr_governor_cfg_t *cfg)
{
    memset(ctx, 0, sizeof(*ctx));

    /* Apply configuration or defaults */
    if (cfg) {
        ctx->cfg = *cfg;
    } else {
        ctx->cfg.cpu_pkg_pl1_watts[0] = 125;
        ctx->cfg.cpu_pkg_pl1_watts[1] = 125;
        ctx->cfg.cpu_pkg_pl2_watts[0] = 250;
        ctx->cfg.cpu_pkg_pl2_watts[1] = 250;
        ctx->cfg.cpu_pkg_time_window_us = 28000000;
        for (int i = 0; i < 4; i++)
            ctx->cfg.gpu_power_limit_watts[i] = 300;
        ctx->cfg.prepump_duration_s  = 2.0;
        ctx->cfg.preheat_target_c    = 70.0;
        ctx->cfg.cooling_rate_limit  = 1.5;
        ctx->cfg.thermal_critical_c  = 105.0;
        ctx->cfg.tick_interval_ms    = 100;
    }

    /* Initialize RAPL */
    int ret = rapl_init(&g_rapl);
    if (ret)
        fprintf(stderr, "[aeon-gov] RAPL initialization failed, CPU domain disabled\n");

    /* Initialize GPU queue and worker */
    gpu_queue_init(&g_gpu_queue);
    ret = gpu_worker_init(&g_gpu_worker, &g_gpu_queue);
    if (ret == 0) {
        /* Start GPU worker thread */
        pthread_create(&g_gpu_thread, NULL, gpu_worker_thread, &g_gpu_worker);
        pthread_detach(g_gpu_thread);
    } else {
        fprintf(stderr, "[aeon-gov] GPU worker init failed, GPU domain disabled\n");
    }

    /* Initialize thermal FSM */
    therm_fsm_cfg_t therm_cfg = {
        .prepump_duration_s = ctx->cfg.prepump_duration_s,
        .preheat_target_c   = ctx->cfg.preheat_target_c,
        .cooling_rate_max   = ctx->cfg.cooling_rate_limit,
        .emergency_temp_c   = ctx->cfg.thermal_critical_c,
        .idle_target_c      = 35.0,
    };
    therm_fsm_init(&g_thermal_fsm, &therm_cfg);

    ctx->initialized = true;
    fprintf(stderr, "[aeon-gov] Power governor initialized\n");
    return 0;
}

/* ================================================================
 *  Governor Tick
 * ================================================================ */

int pwr_governor_tick(pwr_governor_ctx_t *ctx)
{
    if (!ctx->initialized)
        return -1;

    uint64_t now_ns = get_ns();

    /* --- Read CPU telemetry --- */
    for (int i = 0; i < g_rapl.num_packages && i < 2; i++) {
        pwr_domain_state_t *ds = &ctx->domains[PWR_DOMAIN_CPU_PKG0 + i];
        rapl_read_power(&g_rapl, i, &ds->current_power_w);
        rapl_read_temperature(&g_rapl, i, &ds->current_temp_c);
        ds->last_update_ns = now_ns;
    }

    /* --- Read GPU telemetry --- */
    for (uint32_t i = 0; i < g_gpu_worker.num_devices && i < 4; i++) {
        gpu_telemetry_t gt;
        gpu_worker_get_telemetry(&g_gpu_worker, i, &gt);
        pwr_domain_state_t *ds = &ctx->domains[PWR_DOMAIN_GPU0 + i];
        ds->current_power_w  = gt.power_w;
        ds->current_temp_c   = gt.temp_c;
        ds->last_update_ns   = now_ns;
    }

    /* --- Find max temperature across all domains --- */
    double max_temp = 0.0;
    for (int i = 0; i < PWR_DOMAIN_MAX; i++) {
        if (ctx->domains[i].current_temp_c > max_temp)
            max_temp = ctx->domains[i].current_temp_c;
    }

    /* --- Tick thermal FSM --- */
    therm_fsm_tick(&g_thermal_fsm, max_temp, now_ns);
    double power_scale = therm_fsm_get_power_scale(&g_thermal_fsm);

    /* --- Apply power scaling to CPU domains --- */
    for (int i = 0; i < g_rapl.num_packages && i < 2; i++) {
        uint32_t scaled_pl1 = (uint32_t)(ctx->cfg.cpu_pkg_pl1_watts[i] * power_scale);
        uint32_t scaled_pl2 = (uint32_t)(ctx->cfg.cpu_pkg_pl2_watts[i] * power_scale);
        if (scaled_pl1 < 15) scaled_pl1 = 15;  /* Minimum viable power */
        if (scaled_pl2 < 15) scaled_pl2 = 15;

        rapl_set_power_limit(&g_rapl, i, scaled_pl1, scaled_pl2,
                             ctx->cfg.cpu_pkg_time_window_us);
        ctx->domains[PWR_DOMAIN_CPU_PKG0 + i].capped = (power_scale < 1.0);
    }

    /* --- Apply power scaling to GPU domains --- */
    for (uint32_t i = 0; i < g_gpu_worker.num_devices && i < 4; i++) {
        uint32_t scaled_watts = (uint32_t)(ctx->cfg.gpu_power_limit_watts[i] *
                                           power_scale);
        if (scaled_watts < 50) scaled_watts = 50;

        gpu_cmd_t cmd = {
            .type        = GPU_CMD_SET_POWER_LIMIT,
            .device_idx  = i,
            .value       = scaled_watts,
            .timestamp_ns = now_ns,
            .sequence    = (uint32_t)ctx->tick_count,
        };
        gpu_queue_push(&g_gpu_queue, &cmd);
        ctx->domains[PWR_DOMAIN_GPU0 + i].capped = (power_scale < 1.0);
    }

    ctx->tick_count++;
    return 0;
}

/* ================================================================
 *  Governor Loop
 * ================================================================ */

int pwr_governor_run(pwr_governor_ctx_t *ctx)
{
    ctx->running = true;

    /* Initiate thermal ramp-up */
    therm_fsm_event(&g_thermal_fsm, THERM_EVT_START);

    while (ctx->running) {
        pwr_governor_tick(ctx);
        usleep(ctx->cfg.tick_interval_ms * 1000);
    }

    return 0;
}

void pwr_governor_stop(pwr_governor_ctx_t *ctx)
{
    ctx->running = false;
    therm_fsm_event(&g_thermal_fsm, THERM_EVT_SHUTDOWN_REQ);
}

void pwr_governor_destroy(pwr_governor_ctx_t *ctx)
{
    pwr_governor_stop(ctx);
    gpu_worker_stop(&g_gpu_worker);
    gpu_worker_destroy(&g_gpu_worker);
    rapl_destroy(&g_rapl);
    ctx->initialized = false;
}

void pwr_governor_telemetry(const pwr_governor_ctx_t *ctx,
                            pwr_domain_state_t out[PWR_DOMAIN_MAX])
{
    memcpy(out, ctx->domains, sizeof(ctx->domains));
}

int pwr_governor_override(pwr_governor_ctx_t *ctx, pwr_domain_t domain,
                          uint32_t watts)
{
    if (domain >= PWR_DOMAIN_MAX)
        return -1;

    if (domain <= PWR_DOMAIN_CPU_PKG1) {
        int pkg = domain - PWR_DOMAIN_CPU_PKG0;
        return rapl_set_power_limit(&g_rapl, pkg, watts, watts * 2,
                                    ctx->cfg.cpu_pkg_time_window_us);
    } else {
        uint32_t gpu_idx = domain - PWR_DOMAIN_GPU0;
        gpu_cmd_t cmd = {
            .type       = GPU_CMD_SET_POWER_LIMIT,
            .device_idx = gpu_idx,
            .value      = watts,
            .timestamp_ns = get_ns(),
        };
        return gpu_queue_push(&g_gpu_queue, &cmd) ? 0 : -1;
    }
}
