/*
 * Project Aeon-Shield — RAPL Power Clamp Implementation
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Linux powercap sysfs (/sys/class/powercap/intel-rapl) reader/writer
 * for CPU package power limits, energy telemetry, and temperature.
 */

#define _GNU_SOURCE
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <dirent.h>
#include <time.h>
#include <unistd.h>

#include "rapl_clamp.h"

/* ================================================================
 *  Sysfs Helpers
 * ================================================================ */

static int sysfs_read_u64(const char *path, uint64_t *val)
{
    FILE *fp = fopen(path, "r");
    if (!fp)
        return -errno;
    int ret = (fscanf(fp, "%lu", val) == 1) ? 0 : -EIO;
    fclose(fp);
    return ret;
}

static int sysfs_write_u64(const char *path, uint64_t val)
{
    FILE *fp = fopen(path, "w");
    if (!fp)
        return -errno;
    int ret = (fprintf(fp, "%lu", val) > 0) ? 0 : -EIO;
    fclose(fp);
    return ret;
}

static int sysfs_read_str(const char *path, char *buf, size_t len)
{
    FILE *fp = fopen(path, "r");
    if (!fp)
        return -errno;
    if (!fgets(buf, (int)len, fp)) {
        fclose(fp);
        return -EIO;
    }
    fclose(fp);
    /* Strip trailing newline */
    size_t l = strlen(buf);
    if (l > 0 && buf[l - 1] == '\n')
        buf[l - 1] = '\0';
    return 0;
}

static uint64_t timespec_to_ns(void)
{
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000000000ULL + (uint64_t)ts.tv_nsec;
}

/* ================================================================
 *  Package Discovery
 * ================================================================ */

int rapl_init(rapl_ctx_t *ctx)
{
    memset(ctx, 0, sizeof(*ctx));

    DIR *dir = opendir(RAPL_SYSFS_BASE);
    if (!dir) {
        fprintf(stderr, "[aeon-rapl] powercap sysfs not available: %s\n",
                strerror(errno));
        return -ENODEV;
    }

    struct dirent *ent;
    while ((ent = readdir(dir)) != NULL && ctx->num_packages < RAPL_MAX_PACKAGES) {
        /* Look for intel-rapl:N directories */
        if (strncmp(ent->d_name, "intel-rapl:", 11) != 0)
            continue;

        /* Skip sub-domains (intel-rapl:N:M) */
        const char *suffix = ent->d_name + 11;
        if (strchr(suffix, ':') != NULL)
            continue;

        rapl_package_t *pkg = &ctx->packages[ctx->num_packages];
        pkg->package_id = atoi(suffix);

        snprintf(pkg->sysfs_path, sizeof(pkg->sysfs_path),
                 "%s/%s", RAPL_SYSFS_BASE, ent->d_name);

        /* Read package name */
        char name_path[512];
        snprintf(name_path, sizeof(name_path), "%s/name", pkg->sysfs_path);
        if (sysfs_read_str(name_path, pkg->name, sizeof(pkg->name)) != 0)
            snprintf(pkg->name, sizeof(pkg->name), "package-%d", pkg->package_id);

        /* Read max energy range */
        char range_path[512];
        snprintf(range_path, sizeof(range_path),
                 "%s/max_energy_range_uj", pkg->sysfs_path);
        sysfs_read_u64(range_path, &pkg->max_energy_range_uj);

        /* Read initial energy counter */
        char energy_path[512];
        snprintf(energy_path, sizeof(energy_path),
                 "%s/energy_uj", pkg->sysfs_path);
        sysfs_read_u64(energy_path, &pkg->last_energy_uj);
        pkg->last_timestamp_ns = timespec_to_ns();

        pkg->available = true;
        ctx->num_packages++;

        fprintf(stderr, "[aeon-rapl] Found %s (package %d) at %s\n",
                pkg->name, pkg->package_id, pkg->sysfs_path);
    }
    closedir(dir);

    if (ctx->num_packages == 0) {
        fprintf(stderr, "[aeon-rapl] No RAPL packages found\n");
        return -ENODEV;
    }

    ctx->initialized = true;
    return 0;
}

void rapl_destroy(rapl_ctx_t *ctx)
{
    ctx->initialized = false;
    ctx->num_packages = 0;
}

/* ================================================================
 *  Energy & Power Readings
 * ================================================================ */

int rapl_read_energy(rapl_ctx_t *ctx, int pkg_id, uint64_t *energy_uj)
{
    if (!ctx->initialized || pkg_id < 0 || pkg_id >= ctx->num_packages)
        return -EINVAL;

    rapl_package_t *pkg = &ctx->packages[pkg_id];
    if (!pkg->available)
        return -ENODEV;

    char path[512];
    snprintf(path, sizeof(path), "%s/energy_uj", pkg->sysfs_path);
    return sysfs_read_u64(path, energy_uj);
}

int rapl_read_power(rapl_ctx_t *ctx, int pkg_id, double *power_w)
{
    if (!ctx->initialized || pkg_id < 0 || pkg_id >= ctx->num_packages)
        return -EINVAL;

    rapl_package_t *pkg = &ctx->packages[pkg_id];
    if (!pkg->available)
        return -ENODEV;

    uint64_t energy_uj;
    int ret = rapl_read_energy(ctx, pkg_id, &energy_uj);
    if (ret)
        return ret;

    uint64_t now_ns = timespec_to_ns();
    uint64_t dt_ns  = now_ns - pkg->last_timestamp_ns;

    if (dt_ns == 0) {
        *power_w = pkg->current_power_w;
        return 0;
    }

    /* Handle energy counter wraparound */
    uint64_t delta_uj;
    if (energy_uj >= pkg->last_energy_uj) {
        delta_uj = energy_uj - pkg->last_energy_uj;
    } else {
        delta_uj = (pkg->max_energy_range_uj - pkg->last_energy_uj) + energy_uj;
    }

    /* P = dE / dt  →  W = µJ / ns × 1e3 */
    *power_w = (double)delta_uj / ((double)dt_ns / 1e9) / 1e6;
    pkg->current_power_w  = *power_w;
    pkg->last_energy_uj   = energy_uj;
    pkg->last_timestamp_ns = now_ns;

    return 0;
}

/* ================================================================
 *  Power Limit Control
 * ================================================================ */

int rapl_set_power_limit(rapl_ctx_t *ctx, int pkg_id,
                         uint32_t pl1_watts, uint32_t pl2_watts,
                         uint32_t time_window_us)
{
    if (!ctx->initialized || pkg_id < 0 || pkg_id >= ctx->num_packages)
        return -EINVAL;

    rapl_package_t *pkg = &ctx->packages[pkg_id];
    if (!pkg->available)
        return -ENODEV;

    char path[512];
    int ret;

    /* constraint_0 = PL1 (long-term / sustained) */
    snprintf(path, sizeof(path),
             "%s/constraint_0_power_limit_uw", pkg->sysfs_path);
    ret = sysfs_write_u64(path, (uint64_t)pl1_watts * 1000000ULL);
    if (ret) {
        fprintf(stderr, "[aeon-rapl] Failed to set PL1 on package %d: %s\n",
                pkg_id, strerror(-ret));
        return ret;
    }

    if (time_window_us > 0) {
        snprintf(path, sizeof(path),
                 "%s/constraint_0_time_window_us", pkg->sysfs_path);
        sysfs_write_u64(path, time_window_us);
    }

    /* Enable PL1 */
    snprintf(path, sizeof(path), "%s/enabled", pkg->sysfs_path);
    sysfs_write_u64(path, 1);

    /* constraint_1 = PL2 (short-term / burst) */
    if (pl2_watts > 0) {
        snprintf(path, sizeof(path),
                 "%s/constraint_1_power_limit_uw", pkg->sysfs_path);
        ret = sysfs_write_u64(path, (uint64_t)pl2_watts * 1000000ULL);
        if (ret)
            fprintf(stderr, "[aeon-rapl] Warning: PL2 set failed on package %d\n",
                    pkg_id);
    }

    fprintf(stderr, "[aeon-rapl] Package %d: PL1=%uW PL2=%uW window=%uµs\n",
            pkg_id, pl1_watts, pl2_watts, time_window_us);
    return 0;
}

int rapl_get_power_limit(rapl_ctx_t *ctx, int pkg_id,
                         uint32_t *pl1_watts, uint32_t *pl2_watts)
{
    if (!ctx->initialized || pkg_id < 0 || pkg_id >= ctx->num_packages)
        return -EINVAL;

    rapl_package_t *pkg = &ctx->packages[pkg_id];
    char path[512];
    uint64_t val;

    if (pl1_watts) {
        snprintf(path, sizeof(path),
                 "%s/constraint_0_power_limit_uw", pkg->sysfs_path);
        if (sysfs_read_u64(path, &val) == 0)
            *pl1_watts = (uint32_t)(val / 1000000ULL);
    }

    if (pl2_watts) {
        snprintf(path, sizeof(path),
                 "%s/constraint_1_power_limit_uw", pkg->sysfs_path);
        if (sysfs_read_u64(path, &val) == 0)
            *pl2_watts = (uint32_t)(val / 1000000ULL);
    }

    return 0;
}

/* ================================================================
 *  Temperature (via coretemp / hwmon)
 * ================================================================ */

int rapl_read_temperature(rapl_ctx_t *ctx, int pkg_id, double *temp_c)
{
    if (!ctx->initialized || pkg_id < 0 || pkg_id >= ctx->num_packages)
        return -EINVAL;

    /*
     * RAPL sysfs doesn't expose temperature directly.
     * Read from hwmon / coretemp zone for the matching package.
     * Try /sys/class/thermal/thermal_zone<N>/temp
     */
    char path[256];
    for (int zone = 0; zone < 20; zone++) {
        snprintf(path, sizeof(path),
                 "/sys/class/thermal/thermal_zone%d/type", zone);
        char type_buf[64];
        if (sysfs_read_str(path, type_buf, sizeof(type_buf)) != 0)
            continue;

        /* Match x86_pkg_temp for the right package */
        if (strstr(type_buf, "x86_pkg_temp") != NULL ||
            strstr(type_buf, "coretemp")     != NULL) {
            /* Very rough: zone 0 = package 0, etc. */
            if (zone / 1 != pkg_id)
                continue;

            snprintf(path, sizeof(path),
                     "/sys/class/thermal/thermal_zone%d/temp", zone);
            uint64_t millic;
            if (sysfs_read_u64(path, &millic) == 0) {
                *temp_c = (double)millic / 1000.0;
                return 0;
            }
        }
    }

    /* Fallback: no temperature sensor found */
    *temp_c = -1.0;
    return -ENODEV;
}
