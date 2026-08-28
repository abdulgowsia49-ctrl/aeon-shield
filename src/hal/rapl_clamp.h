/*
 * Project Aeon-Shield — RAPL Power Clamp Header
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

#ifndef AEONSHIELD_RAPL_CLAMP_H
#define AEONSHIELD_RAPL_CLAMP_H

#include <stdint.h>
#include <stdbool.h>

#ifdef __cplusplus
extern "C" {
#endif

#define RAPL_MAX_PACKAGES  8
#define RAPL_SYSFS_BASE    "/sys/class/powercap/intel-rapl"

typedef struct rapl_package {
    int      package_id;
    char     name[64];
    char     sysfs_path[256];
    uint64_t max_energy_range_uj;
    uint64_t last_energy_uj;
    uint64_t last_timestamp_ns;
    double   current_power_w;
    bool     available;
} rapl_package_t;

typedef struct rapl_ctx {
    rapl_package_t  packages[RAPL_MAX_PACKAGES];
    int             num_packages;
    bool            initialized;
} rapl_ctx_t;

int    rapl_init(rapl_ctx_t *ctx);
void   rapl_destroy(rapl_ctx_t *ctx);
int    rapl_read_power(rapl_ctx_t *ctx, int pkg_id, double *power_w);
int    rapl_read_energy(rapl_ctx_t *ctx, int pkg_id, uint64_t *energy_uj);
int    rapl_set_power_limit(rapl_ctx_t *ctx, int pkg_id,
                            uint32_t pl1_watts, uint32_t pl2_watts,
                            uint32_t time_window_us);
int    rapl_get_power_limit(rapl_ctx_t *ctx, int pkg_id,
                            uint32_t *pl1_watts, uint32_t *pl2_watts);
int    rapl_read_temperature(rapl_ctx_t *ctx, int pkg_id, double *temp_c);

#ifdef __cplusplus
}
#endif

#endif /* AEONSHIELD_RAPL_CLAMP_H */
