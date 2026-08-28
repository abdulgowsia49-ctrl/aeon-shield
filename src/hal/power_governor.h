/*
 * Project Aeon-Shield — Unified Power Governor Header
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Multi-domain power controller orchestrating CPU (RAPL), GPU (NVML),
 * and thermal FSM subsystems.
 */

#ifndef AEONSHIELD_POWER_GOVERNOR_H
#define AEONSHIELD_POWER_GOVERNOR_H

#include <stdint.h>
#include <stdbool.h>

#ifdef __cplusplus
extern "C" {
#endif

/* ---------- Power Domain Enumeration ---------- */

typedef enum {
    PWR_DOMAIN_CPU_PKG0  = 0,
    PWR_DOMAIN_CPU_PKG1  = 1,
    PWR_DOMAIN_GPU0      = 2,
    PWR_DOMAIN_GPU1      = 3,
    PWR_DOMAIN_GPU2      = 4,
    PWR_DOMAIN_GPU3      = 5,
    PWR_DOMAIN_MAX       = 6,
} pwr_domain_t;

/* ---------- Governor Configuration ---------- */

typedef struct pwr_governor_cfg {
    /* CPU RAPL limits (watts) */
    uint32_t  cpu_pkg_pl1_watts[2];     /* Package power limit 1 (sustained) */
    uint32_t  cpu_pkg_pl2_watts[2];     /* Package power limit 2 (burst)     */
    uint32_t  cpu_pkg_time_window_us;   /* PL1 time window in microseconds   */

    /* GPU power limits (watts) */
    uint32_t  gpu_power_limit_watts[4]; /* Per-GPU power cap                 */

    /* Thermal FSM parameters */
    double    prepump_duration_s;       /* Hydraulic pre-pump duration (2.0s) */
    double    preheat_target_c;         /* Pre-heat target temperature (70°C) */
    double    cooling_rate_limit;       /* Max |dTj/dt| in °C/min (1.5)       */
    double    thermal_critical_c;       /* Emergency shutdown temperature      */

    /* Tick interval */
    uint32_t  tick_interval_ms;         /* Governor tick period (100ms)        */
} pwr_governor_cfg_t;

/* ---------- Governor State ---------- */

typedef struct pwr_domain_state {
    double    current_power_w;
    double    current_temp_c;
    double    dtj_dt;               /* Temperature rate of change (°C/min) */
    uint64_t  last_update_ns;
    bool      capped;
} pwr_domain_state_t;

typedef struct pwr_governor_ctx {
    pwr_governor_cfg_t    cfg;
    pwr_domain_state_t    domains[PWR_DOMAIN_MAX];
    bool                  initialized;
    volatile bool         running;
    uint64_t              tick_count;
} pwr_governor_ctx_t;

/* ---------- Public API ---------- */

/**
 * Initialize the governor with default or specified configuration.
 * Returns 0 on success.
 */
int pwr_governor_init(pwr_governor_ctx_t *ctx, const pwr_governor_cfg_t *cfg);

/**
 * Execute one governor tick: read sensors, run FSM, apply clamps.
 */
int pwr_governor_tick(pwr_governor_ctx_t *ctx);

/**
 * Run the governor loop (blocking). Ticks at cfg.tick_interval_ms.
 */
int pwr_governor_run(pwr_governor_ctx_t *ctx);

/**
 * Signal the governor to stop.
 */
void pwr_governor_stop(pwr_governor_ctx_t *ctx);

/**
 * Clean shutdown: release RAPL/NVML handles.
 */
void pwr_governor_destroy(pwr_governor_ctx_t *ctx);

/**
 * Get a snapshot of the current telemetry for all domains.
 */
void pwr_governor_telemetry(const pwr_governor_ctx_t *ctx,
                            pwr_domain_state_t out[PWR_DOMAIN_MAX]);

/**
 * Force a domain power limit override (watts). 0 = remove override.
 */
int pwr_governor_override(pwr_governor_ctx_t *ctx, pwr_domain_t domain,
                          uint32_t watts);

#ifdef __cplusplus
}
#endif

#endif /* AEONSHIELD_POWER_GOVERNOR_H */
