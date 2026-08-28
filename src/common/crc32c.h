/*
 * Project Aeon-Shield — SSE 4.2 CRC32C Header
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

#ifndef AEONSHIELD_CRC32C_H
#define AEONSHIELD_CRC32C_H

#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>

#ifdef __cplusplus
extern "C" {
#endif

/**
 * Compute CRC32C (Castagnoli) checksum.
 * Uses hardware SSE 4.2 intrinsics when available, software fallback otherwise.
 *
 * @param crc     Initial CRC value (pass 0 for new computation).
 * @param buf     Data buffer.
 * @param len     Buffer length in bytes.
 * @return Updated CRC32C value.
 */
uint32_t crc32c(uint32_t crc, const void *buf, size_t len);

/**
 * Check if hardware CRC32C (SSE 4.2) is available on this CPU.
 */
bool crc32c_hw_available(void);

/**
 * Convenience: compute + finalize CRC32C for a buffer.
 */
static inline uint32_t crc32c_compute(const void *buf, size_t len)
{
    return crc32c(0, buf, len);
}

/**
 * Verify that a buffer matches its expected CRC32C.
 */
static inline bool crc32c_verify(const void *buf, size_t len, uint32_t expected)
{
    return crc32c_compute(buf, len) == expected;
}

#ifdef __cplusplus
}
#endif

#endif /* AEONSHIELD_CRC32C_H */
