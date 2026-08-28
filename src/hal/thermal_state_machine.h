/*
 * Project Aeon-Shield — Bidirectional Thermal State Machine Header
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

#ifndef AEONSHIELD_THERMAL_STATE_MACHINE_H
#define AEONSHIELD_THERMAL_STATE_MACHINE_H

#include <stdint.h>
#include <stdbool.h>

#ifdef __cplusplus
extern "C" {
#endif

/* ---------- FSM States ---------- */

typedef enum {
    THERM_STATE_IDLE            = 0,
    THERM_STATE_HYDRAULIC_PUMP  = 1,  /* 2.0s hydraulic pre-pump        */
    THERM_STATE_PREHEAT         = 2,  /* Ramp to 70°C pre-heat target   */
    THERM_STATE_ACTIVE          = 3,  /* Normal operating mode          */
    THERM_STATE_COOLING         = 4,  /* Controlled cooldown            */
    THERM_STATE_EMERGENCY       = 5,  /* Thermal emergency shutdown     */
    THERM_STATE_MAX             = 6,
} therm_state_t;

/* ---------- Transition Events ---------- */

typedef enum {
    THERM_EVT_START             = 0,
    THERM_EVT_PUMP_COMPLETE     = 1,
    THERM_EVT_PREHEAT_REACHED   = 2,
    THERM_EVT_ACTIVE_STABLE     = 3,
    THERM_EVT_SHUTDOWN_REQ      = 4,
    THERM_EVT_COOLING_COMPLETE  = 5,
    THERM_EVT_OVERHEAT          = 6,
    THERM_EVT_EMERGENCY_CLEAR   = 7,
} therm_event_t;

/* ---------- FSM Configuration ---------- */

typedef struct therm_fsm_cfg {
    double   prepump_duration_s;     /* Duration of hydraulic pre-pump (2.0)   */
    double   preheat_target_c;       /* Target temperature for pre-heat (70.0) */
    double   cooling_rate_max;       /* Max |dTj/dt| in °C/min (1.5)           */
    double   emergency_temp_c;       /* Emergency shutdown threshold (105.0)   */
    double   idle_target_c;          /* Target for cooldown completion (35.0)   */
} therm_fsm_cfg_t;

/* ---------- FSM Context ---------- */

typedef struct therm_fsm_ctx {
    therm_state_t   state;
    therm_state_t   prev_state;
    therm_fsm_cfg_t cfg;

    /* Timing */
    double          state_elapsed_s;  /* Time spent in current state          */
    uint64_t        state_enter_ns;   /* Timestamp of state entry             */
    uint64_t        last_tick_ns;

    /* Thermal tracking */
    double          current_temp_c;
    double          prev_temp_c;
    double          dtj_dt;           /* °C/min rate of change                */
    double          peak_temp_c;

    /* Cooling clamp */
    double          cooling_start_temp;
    double          cooling_target_power_pct;  /* Power reduction percentage  */

    /* Statistics */
    uint64_t        transition_count;
    uint64_t        emergency_count;
} therm_fsm_ctx_t;

/* ---------- API ---------- */

void therm_fsm_init(therm_fsm_ctx_t *ctx, const therm_fsm_cfg_t *cfg);
void therm_fsm_tick(therm_fsm_ctx_t *ctx, double current_temp_c,
                    uint64_t now_ns);
void therm_fsm_event(therm_fsm_ctx_t *ctx, therm_event_t evt);
therm_state_t therm_fsm_get_state(const therm_fsm_ctx_t *ctx);
double therm_fsm_get_power_scale(const therm_fsm_ctx_t *ctx);
const char *therm_state_name(therm_state_t state);

#ifdef __cplusplus
}
#endif

#endif /* AEONSHIELD_THERMAL_STATE_MACHINE_H */
