/*
 * Project Aeon-Shield — Bidirectional Thermal State Machine
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Full FSM: IDLE → HYDRAULIC_PUMP (2.0s) → PREHEAT (70°C) →
 *           ACTIVE ↔ COOLING (|dTj/dt| ≤ 1.5°C/min) → IDLE
 *           Any state → EMERGENCY on overheat.
 */

#define _GNU_SOURCE
#include <stdio.h>
#include <string.h>
#include <math.h>

#include "thermal_state_machine.h"

/* ================================================================
 *  State Name Strings
 * ================================================================ */

static const char *state_names[] = {
    [THERM_STATE_IDLE]           = "IDLE",
    [THERM_STATE_HYDRAULIC_PUMP] = "HYDRAULIC_PUMP",
    [THERM_STATE_PREHEAT]        = "PREHEAT",
    [THERM_STATE_ACTIVE]         = "ACTIVE",
    [THERM_STATE_COOLING]        = "COOLING",
    [THERM_STATE_EMERGENCY]      = "EMERGENCY",
};

const char *therm_state_name(therm_state_t state)
{
    if (state >= THERM_STATE_MAX)
        return "UNKNOWN";
    return state_names[state];
}

/* ================================================================
 *  Internal: State Transition
 * ================================================================ */

static void enter_state(therm_fsm_ctx_t *ctx, therm_state_t new_state,
                        uint64_t now_ns)
{
    ctx->prev_state    = ctx->state;
    ctx->state         = new_state;
    ctx->state_enter_ns = now_ns;
    ctx->state_elapsed_s = 0.0;
    ctx->transition_count++;

    fprintf(stderr, "[aeon-therm] %s → %s (Tj=%.1f°C, dTj/dt=%.2f°C/min)\n",
            therm_state_name(ctx->prev_state),
            therm_state_name(new_state),
            ctx->current_temp_c, ctx->dtj_dt);

    /* State-specific entry actions */
    switch (new_state) {
    case THERM_STATE_COOLING:
        ctx->cooling_start_temp = ctx->current_temp_c;
        ctx->cooling_target_power_pct = 0.5;  /* Start at 50% power */
        break;
    case THERM_STATE_EMERGENCY:
        ctx->emergency_count++;
        ctx->cooling_target_power_pct = 0.0;  /* Full shutdown */
        break;
    default:
        break;
    }
}

/* ================================================================
 *  Initialization
 * ================================================================ */

void therm_fsm_init(therm_fsm_ctx_t *ctx, const therm_fsm_cfg_t *cfg)
{
    memset(ctx, 0, sizeof(*ctx));

    if (cfg) {
        ctx->cfg = *cfg;
    } else {
        /* Apply defaults */
        ctx->cfg.prepump_duration_s = 2.0;
        ctx->cfg.preheat_target_c   = 70.0;
        ctx->cfg.cooling_rate_max   = 1.5;    /* °C/min */
        ctx->cfg.emergency_temp_c   = 105.0;
        ctx->cfg.idle_target_c      = 35.0;
    }

    ctx->state     = THERM_STATE_IDLE;
    ctx->prev_state = THERM_STATE_IDLE;
}

/* ================================================================
 *  Tick: Called by governor at regular intervals with sensor data
 * ================================================================ */

void therm_fsm_tick(therm_fsm_ctx_t *ctx, double current_temp_c,
                    uint64_t now_ns)
{
    /* Compute dt */
    double dt_s = 0.0;
    if (ctx->last_tick_ns > 0)
        dt_s = (double)(now_ns - ctx->last_tick_ns) / 1e9;

    ctx->last_tick_ns = now_ns;

    /* Update temperature tracking */
    ctx->prev_temp_c    = ctx->current_temp_c;
    ctx->current_temp_c = current_temp_c;

    if (current_temp_c > ctx->peak_temp_c)
        ctx->peak_temp_c = current_temp_c;

    /* Compute rate of change (°C/min) */
    if (dt_s > 0.0)
        ctx->dtj_dt = (current_temp_c - ctx->prev_temp_c) / dt_s * 60.0;

    /* Update state elapsed time */
    if (ctx->state_enter_ns > 0)
        ctx->state_elapsed_s = (double)(now_ns - ctx->state_enter_ns) / 1e9;

    /* === Emergency check (any state) === */
    if (current_temp_c >= ctx->cfg.emergency_temp_c &&
        ctx->state != THERM_STATE_EMERGENCY) {
        enter_state(ctx, THERM_STATE_EMERGENCY, now_ns);
        return;
    }

    /* === State-specific logic === */
    switch (ctx->state) {

    case THERM_STATE_IDLE:
        /* Waiting for external START event */
        break;

    case THERM_STATE_HYDRAULIC_PUMP:
        /* Pre-pump phase: hold for configured duration */
        if (ctx->state_elapsed_s >= ctx->cfg.prepump_duration_s) {
            enter_state(ctx, THERM_STATE_PREHEAT, now_ns);
        }
        break;

    case THERM_STATE_PREHEAT:
        /* Ramp temperature up to pre-heat target */
        if (current_temp_c >= ctx->cfg.preheat_target_c) {
            enter_state(ctx, THERM_STATE_ACTIVE, now_ns);
        }
        break;

    case THERM_STATE_ACTIVE:
        /* Monitor for thermal excursion requiring cooling */
        if (fabs(ctx->dtj_dt) > ctx->cfg.cooling_rate_max * 2.0) {
            /* Excessive rate of change — initiate controlled cooling */
            enter_state(ctx, THERM_STATE_COOLING, now_ns);
        }
        break;

    case THERM_STATE_COOLING: {
        /*
         * Controlled cooldown: enforce |dTj/dt| <= 1.5°C/min.
         * Modulate power reduction to achieve target cooling rate.
         */
        double abs_rate = fabs(ctx->dtj_dt);

        if (abs_rate > ctx->cfg.cooling_rate_max) {
            /* Cooling too fast — increase power (slow the cooling) */
            ctx->cooling_target_power_pct += 0.05;
            if (ctx->cooling_target_power_pct > 1.0)
                ctx->cooling_target_power_pct = 1.0;
        } else if (abs_rate < ctx->cfg.cooling_rate_max * 0.5) {
            /* Cooling too slow — decrease power (speed up cooling) */
            ctx->cooling_target_power_pct -= 0.02;
            if (ctx->cooling_target_power_pct < 0.1)
                ctx->cooling_target_power_pct = 0.1;
        }

        /* Check if we've reached idle temperature */
        if (current_temp_c <= ctx->cfg.idle_target_c) {
            enter_state(ctx, THERM_STATE_IDLE, now_ns);
        }
        /* Check if temperature has stabilized for re-activation */
        else if (current_temp_c <= ctx->cfg.preheat_target_c &&
                 abs_rate < ctx->cfg.cooling_rate_max * 0.3 &&
                 ctx->state_elapsed_s > 10.0) {
            enter_state(ctx, THERM_STATE_ACTIVE, now_ns);
        }
        break;
    }

    case THERM_STATE_EMERGENCY:
        /* Wait for temperature to drop below safe threshold */
        if (current_temp_c < ctx->cfg.emergency_temp_c - 20.0) {
            enter_state(ctx, THERM_STATE_COOLING, now_ns);
        }
        break;

    default:
        enter_state(ctx, THERM_STATE_IDLE, now_ns);
        break;
    }
}

/* ================================================================
 *  External Event Injection
 * ================================================================ */

void therm_fsm_event(therm_fsm_ctx_t *ctx, therm_event_t evt)
{
    uint64_t now_ns = ctx->last_tick_ns;

    switch (evt) {
    case THERM_EVT_START:
        if (ctx->state == THERM_STATE_IDLE)
            enter_state(ctx, THERM_STATE_HYDRAULIC_PUMP, now_ns);
        break;

    case THERM_EVT_SHUTDOWN_REQ:
        if (ctx->state == THERM_STATE_ACTIVE ||
            ctx->state == THERM_STATE_PREHEAT)
            enter_state(ctx, THERM_STATE_COOLING, now_ns);
        break;

    case THERM_EVT_OVERHEAT:
        if (ctx->state != THERM_STATE_EMERGENCY)
            enter_state(ctx, THERM_STATE_EMERGENCY, now_ns);
        break;

    case THERM_EVT_EMERGENCY_CLEAR:
        if (ctx->state == THERM_STATE_EMERGENCY)
            enter_state(ctx, THERM_STATE_COOLING, now_ns);
        break;

    default:
        break;
    }
}

/* ================================================================
 *  Query Functions
 * ================================================================ */

therm_state_t therm_fsm_get_state(const therm_fsm_ctx_t *ctx)
{
    return ctx->state;
}

/**
 * Returns a power scaling factor [0.0, 1.0] based on the current FSM state.
 * The governor uses this to modulate power limits.
 */
double therm_fsm_get_power_scale(const therm_fsm_ctx_t *ctx)
{
    switch (ctx->state) {
    case THERM_STATE_IDLE:
        return 0.0;
    case THERM_STATE_HYDRAULIC_PUMP:
        return 0.1;  /* Minimal power during pump phase */
    case THERM_STATE_PREHEAT: {
        /* Linear ramp from 10% to 100% as temperature approaches target */
        double progress = ctx->current_temp_c / ctx->cfg.preheat_target_c;
        if (progress > 1.0) progress = 1.0;
        if (progress < 0.0) progress = 0.0;
        return 0.1 + 0.9 * progress;
    }
    case THERM_STATE_ACTIVE:
        return 1.0;
    case THERM_STATE_COOLING:
        return ctx->cooling_target_power_pct;
    case THERM_STATE_EMERGENCY:
        return 0.0;
    default:
        return 0.0;
    }
}
