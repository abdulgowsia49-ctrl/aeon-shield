/*
 * Project Aeon-Shield — DuckDB Append Sink Header
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

#ifndef AEONSHIELD_DUCKDB_SINK_H
#define AEONSHIELD_DUCKDB_SINK_H

#include <stdint.h>
#include <stdbool.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct duckdb_sink duckdb_sink_t;

duckdb_sink_t *duckdb_sink_create(const char *db_path);
int   duckdb_sink_append(duckdb_sink_t *sink, uint64_t timestamp_ns,
                         uint32_t domain_id, const uint8_t *payload,
                         uint32_t payload_len);
int   duckdb_sink_flush(duckdb_sink_t *sink);
int   duckdb_sink_query_latest(duckdb_sink_t *sink, uint32_t domain_id,
                               uint64_t *timestamp_ns, uint8_t *payload,
                               uint32_t *payload_len);
uint64_t duckdb_sink_row_count(duckdb_sink_t *sink);
void  duckdb_sink_destroy(duckdb_sink_t *sink);

#ifdef __cplusplus
}
#endif

#endif /* AEONSHIELD_DUCKDB_SINK_H */
