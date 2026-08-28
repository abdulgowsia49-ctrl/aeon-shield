/*
 * Project Aeon-Shield — DuckDB Append Sink Implementation
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * C++ DuckDB appender consuming Tier 2 bulk ring buffer slots.
 * Uses in-memory DuckDB for maximum throughput with periodic
 * checkpoint support.
 *
 * Compile: g++ -std=c++17 -O2 duckdb_sink.cpp -lduckdb -o duckdb_sink.o
 */

#include <cstring>
#include <cstdio>
#include <mutex>
#include <memory>

/* DuckDB C API */
#include "duckdb.h"

#include "duckdb_sink.h"

/* ================================================================
 *  Internal Sink Structure
 * ================================================================ */

struct duckdb_sink {
    duckdb_database   db;
    duckdb_connection  con;
    duckdb_appender    appender;
    std::mutex         mtx;
    uint64_t           rows_appended;
    uint64_t           flush_count;
    bool               initialized;
};

/* ================================================================
 *  Lifecycle
 * ================================================================ */

extern "C" duckdb_sink_t *duckdb_sink_create(const char *db_path)
{
    auto *sink = new (std::nothrow) duckdb_sink_t();
    if (!sink)
        return nullptr;

    memset(sink, 0, sizeof(*sink));

    /* Open in-memory or file-backed database */
    const char *path = (db_path && db_path[0] != '\0') ? db_path : nullptr;
    if (duckdb_open(path, &sink->db) != DuckDBSuccess) {
        fprintf(stderr, "[aeon-duck] Failed to open database\n");
        delete sink;
        return nullptr;
    }

    if (duckdb_connect(sink->db, &sink->con) != DuckDBSuccess) {
        fprintf(stderr, "[aeon-duck] Failed to connect\n");
        duckdb_close(&sink->db);
        delete sink;
        return nullptr;
    }

    /* Create telemetry table */
    duckdb_result result;
    const char *ddl =
        "CREATE TABLE IF NOT EXISTS telemetry ("
        "  ts         BIGINT NOT NULL,"
        "  domain_id  INTEGER NOT NULL,"
        "  payload    BLOB NOT NULL,"
        "  ingested   TIMESTAMP DEFAULT current_timestamp"
        ");";

    if (duckdb_query(sink->con, ddl, &result) != DuckDBSuccess) {
        fprintf(stderr, "[aeon-duck] DDL failed: %s\n",
                duckdb_result_error(&result));
        duckdb_destroy_result(&result);
        duckdb_disconnect(&sink->con);
        duckdb_close(&sink->db);
        delete sink;
        return nullptr;
    }
    duckdb_destroy_result(&result);

    /* Create appender for bulk inserts */
    if (duckdb_appender_create(sink->con, nullptr, "telemetry",
                               &sink->appender) != DuckDBSuccess) {
        fprintf(stderr, "[aeon-duck] Appender creation failed\n");
        duckdb_disconnect(&sink->con);
        duckdb_close(&sink->db);
        delete sink;
        return nullptr;
    }

    sink->initialized = true;
    fprintf(stderr, "[aeon-duck] Telemetry sink initialized%s\n",
            path ? " (file-backed)" : " (in-memory)");
    return sink;
}

extern "C" void duckdb_sink_destroy(duckdb_sink_t *sink)
{
    if (!sink)
        return;

    if (sink->initialized) {
        duckdb_appender_flush(sink->appender);
        duckdb_appender_destroy(&sink->appender);
        duckdb_disconnect(&sink->con);
        duckdb_close(&sink->db);
    }

    delete sink;
}

/* ================================================================
 *  Append
 * ================================================================ */

extern "C" int duckdb_sink_append(duckdb_sink_t *sink, uint64_t timestamp_ns,
                                  uint32_t domain_id, const uint8_t *payload,
                                  uint32_t payload_len)
{
    if (!sink || !sink->initialized)
        return -1;

    std::lock_guard<std::mutex> lock(sink->mtx);

    duckdb_appender_begin_row(sink->appender);
    duckdb_append_int64(sink->appender, (int64_t)timestamp_ns);
    duckdb_append_int32(sink->appender, (int32_t)domain_id);

    duckdb_append_blob(sink->appender, payload, payload_len);

    if (duckdb_appender_end_row(sink->appender) != DuckDBSuccess) {
        fprintf(stderr, "[aeon-duck] Append failed: %s\n",
                duckdb_appender_error(sink->appender));
        return -1;
    }

    sink->rows_appended++;

    /* Auto-flush every 10,000 rows */
    if (sink->rows_appended % 10000 == 0) {
        duckdb_appender_flush(sink->appender);
        sink->flush_count++;
    }

    return 0;
}

extern "C" int duckdb_sink_flush(duckdb_sink_t *sink)
{
    if (!sink || !sink->initialized)
        return -1;

    std::lock_guard<std::mutex> lock(sink->mtx);
    duckdb_state ret = duckdb_appender_flush(sink->appender);
    if (ret == DuckDBSuccess)
        sink->flush_count++;
    return (ret == DuckDBSuccess) ? 0 : -1;
}

/* ================================================================
 *  Query
 * ================================================================ */

extern "C" int duckdb_sink_query_latest(duckdb_sink_t *sink,
                                        uint32_t domain_id,
                                        uint64_t *timestamp_ns,
                                        uint8_t *payload,
                                        uint32_t *payload_len)
{
    if (!sink || !sink->initialized)
        return -1;

    std::lock_guard<std::mutex> lock(sink->mtx);

    /* Flush pending appends before querying */
    duckdb_appender_flush(sink->appender);

    char sql[256];
    snprintf(sql, sizeof(sql),
             "SELECT ts, payload FROM telemetry "
             "WHERE domain_id = %d ORDER BY ts DESC LIMIT 1",
             (int)domain_id);

    duckdb_result result;
    if (duckdb_query(sink->con, sql, &result) != DuckDBSuccess) {
        duckdb_destroy_result(&result);
        return -1;
    }

    if (duckdb_row_count(&result) == 0) {
        duckdb_destroy_result(&result);
        return -1;
    }

    /* Extract timestamp */
    if (timestamp_ns) {
        duckdb_value val = duckdb_value_int64(&result, 0, 0);
        *timestamp_ns = (uint64_t)val;
    }

    /* Extract payload blob */
    duckdb_blob blob = duckdb_value_blob(&result, 1, 0);
    if (payload && payload_len) {
        uint32_t copy_len = (*payload_len < blob.size)
                            ? *payload_len : (uint32_t)blob.size;
        memcpy(payload, blob.data, copy_len);
        *payload_len = copy_len;
    }

    duckdb_destroy_result(&result);
    return 0;
}

extern "C" uint64_t duckdb_sink_row_count(duckdb_sink_t *sink)
{
    if (!sink)
        return 0;
    return sink->rows_appended;
}
