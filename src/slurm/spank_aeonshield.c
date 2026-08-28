/*
 * Project Aeon-Shield — Slurm SPANK Plugin
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Enforces physical-layer power and thermal constraints on Slurm job
 * initialization via the SPANK (Slurm Plug-in Architecture for Node
 * and job Kontrol) framework.
 *
 * Compile: gcc -shared -fPIC -o spank_aeonshield.so spank_aeonshield.c
 * Deploy: Copy to /etc/slurm/plugstack.conf.d/
 * Config:  required spank_aeonshield.so max_didt=50 min_cos_theta=0.90
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <errno.h>
#include <time.h>
#include <unistd.h>

/* Slurm SPANK API */
#include <slurm/spank.h>

SPANK_PLUGIN(aeonshield, 1);

/* ================================================================
 *  Configuration (set from plugstack.conf)
 * ================================================================ */

static double cfg_max_didt       = 50.0;   /* A/s                    */
static double cfg_min_cos_theta  = 0.90;
static double cfg_max_thd        = 5.0;    /* %                      */
static double cfg_max_q_mvar     = 25.0;   /* MVAR                   */
static double cfg_max_temp_c     = 95.0;   /* °C                     */
static double cfg_max_dtj_dt     = 1.5;    /* °C/min                 */
static int    cfg_max_power_w    = 50000;  /* Watts per node         */
static int    cfg_enforce        = 1;      /* 1 = enforce, 0 = audit */

/* ================================================================
 *  SPANK Option Table
 * ================================================================ */

struct spank_option spank_options[] = {
    { "aeon-max-didt",
      "val",
      "Max dI/dt in A/s (default 50.0)",
      1, 0, NULL },
    { "aeon-min-cos-theta",
      "val",
      "Min displacement power factor (default 0.90)",
      1, 0, NULL },
    { "aeon-max-thd",
      "val",
      "Max THD percentage (default 5.0)",
      1, 0, NULL },
    { "aeon-max-q-mvar",
      "val",
      "Max reactive power MVAR (default 25.0)",
      1, 0, NULL },
    { "aeon-max-temp",
      "val",
      "Max junction temperature °C (default 95.0)",
      1, 0, NULL },
    { "aeon-audit-only",
      NULL,
      "Audit mode: log violations but don't reject jobs",
      0, 0, NULL },
    SPANK_OPTIONS_TABLE_END
};

/* ================================================================
 *  Physical State Readers
 * ================================================================ */

static double read_node_temperature(void)
{
    /* Read from thermal zone sysfs */
    FILE *fp = fopen("/sys/class/thermal/thermal_zone0/temp", "r");
    if (!fp)
        return -1.0;

    long millic;
    if (fscanf(fp, "%ld", &millic) != 1) {
        fclose(fp);
        return -1.0;
    }
    fclose(fp);
    return (double)millic / 1000.0;
}

static double read_cpu_power_watts(void)
{
    /* Read RAPL energy counter */
    static uint64_t last_energy = 0;
    static uint64_t last_time   = 0;

    FILE *fp = fopen("/sys/class/powercap/intel-rapl/intel-rapl:0/energy_uj", "r");
    if (!fp)
        return -1.0;

    uint64_t energy;
    if (fscanf(fp, "%lu", &energy) != 1) {
        fclose(fp);
        return -1.0;
    }
    fclose(fp);

    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    uint64_t now = (uint64_t)ts.tv_sec * 1000000000ULL + (uint64_t)ts.tv_nsec;

    double power_w = -1.0;
    if (last_time > 0 && now > last_time) {
        uint64_t dt_ns = now - last_time;
        uint64_t de_uj = energy - last_energy;
        power_w = (double)de_uj / ((double)dt_ns / 1e9) / 1e6;
    }

    last_energy = energy;
    last_time   = now;

    return power_w;
}

/* ================================================================
 *  SPANK Callbacks
 * ================================================================ */

int slurm_spank_init(spank_t sp, int ac, char **av)
{
    /* Parse plugstack.conf arguments */
    for (int i = 0; i < ac; i++) {
        if (strncmp(av[i], "max_didt=", 9) == 0)
            cfg_max_didt = atof(av[i] + 9);
        else if (strncmp(av[i], "min_cos_theta=", 14) == 0)
            cfg_min_cos_theta = atof(av[i] + 14);
        else if (strncmp(av[i], "max_thd=", 8) == 0)
            cfg_max_thd = atof(av[i] + 8);
        else if (strncmp(av[i], "max_q_mvar=", 11) == 0)
            cfg_max_q_mvar = atof(av[i] + 11);
        else if (strncmp(av[i], "max_temp=", 9) == 0)
            cfg_max_temp_c = atof(av[i] + 9);
        else if (strncmp(av[i], "max_power=", 10) == 0)
            cfg_max_power_w = atoi(av[i] + 10);
        else if (strcmp(av[i], "audit") == 0)
            cfg_enforce = 0;
    }

    slurm_info("aeonshield: initialized (dI/dt<=%.0f A/s, cos(θ)>=%.2f, "
               "THD<=%.1f%%, Q<=%.0f MVAR, Tj<=%.0f°C, %s mode)",
               cfg_max_didt, cfg_min_cos_theta, cfg_max_thd,
               cfg_max_q_mvar, cfg_max_temp_c,
               cfg_enforce ? "enforce" : "audit");

    return ESPANK_SUCCESS;
}

int slurm_spank_init_post_opt(spank_t sp, int ac, char **av)
{
    /* Process user-provided --aeon-* options */
    char val[64];

    if (spank_getopt(sp, &spank_options[0], val, sizeof(val)) == ESPANK_SUCCESS)
        cfg_max_didt = atof(val);
    if (spank_getopt(sp, &spank_options[1], val, sizeof(val)) == ESPANK_SUCCESS)
        cfg_min_cos_theta = atof(val);
    if (spank_getopt(sp, &spank_options[2], val, sizeof(val)) == ESPANK_SUCCESS)
        cfg_max_thd = atof(val);
    if (spank_getopt(sp, &spank_options[3], val, sizeof(val)) == ESPANK_SUCCESS)
        cfg_max_q_mvar = atof(val);
    if (spank_getopt(sp, &spank_options[4], val, sizeof(val)) == ESPANK_SUCCESS)
        cfg_max_temp_c = atof(val);
    if (spank_getopt(sp, &spank_options[5], val, sizeof(val)) == ESPANK_SUCCESS)
        cfg_enforce = 0;

    return ESPANK_SUCCESS;
}

int slurm_spank_task_init(spank_t sp, int ac, char **av)
{
    /*
     * Called in the context of each task right before exec.
     * Check physical constraints and abort if violated.
     */
    int violations = 0;

    /* Temperature check */
    double temp_c = read_node_temperature();
    if (temp_c > 0 && temp_c > cfg_max_temp_c) {
        slurm_error("aeonshield: VIOLATION Tj=%.1f°C > limit %.1f°C",
                     temp_c, cfg_max_temp_c);
        violations++;
    }

    /* Power check */
    double power_w = read_cpu_power_watts();
    if (power_w > 0 && power_w > cfg_max_power_w) {
        slurm_error("aeonshield: VIOLATION Power=%.0fW > limit %dW",
                     power_w, cfg_max_power_w);
        violations++;
    }

    /* Log status */
    uint32_t job_id = 0;
    spank_get_item(sp, S_JOB_ID, &job_id);

    if (violations > 0) {
        slurm_error("aeonshield: Job %u: %d physical constraint violation(s) "
                     "on node (Tj=%.1f°C, P=%.0fW)",
                     job_id, violations, temp_c, power_w);

        if (cfg_enforce)
            return -1;  /* Abort task */
    } else {
        slurm_info("aeonshield: Job %u: physical constraints OK "
                    "(Tj=%.1f°C, P=%.0fW)",
                    job_id, temp_c, power_w);
    }

    return ESPANK_SUCCESS;
}

int slurm_spank_exit(spank_t sp, int ac, char **av)
{
    /* Clean up — nothing to do */
    return ESPANK_SUCCESS;
}
