/*
 * Project Aeon-Shield — SSE 4.2 CRC32C Implementation
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Hardware-accelerated CRC32C using SSE 4.2 _mm_crc32_* intrinsics
 * with a software fallback using a slice-by-4 lookup table.
 */

#include <string.h>
#include "crc32c.h"

#if defined(__x86_64__) || defined(_M_X64) || defined(__i386__) || defined(_M_IX86)
  #include <cpuid.h>
  #include <nmmintrin.h>
  #define HAS_X86 1
#else
  #define HAS_X86 0
#endif

/* ================================================================
 *  Hardware Detection
 * ================================================================ */

static int hw_detected = -1;

bool crc32c_hw_available(void)
{
    if (hw_detected >= 0)
        return (bool)hw_detected;

#if HAS_X86
    unsigned int eax, ebx, ecx, edx;
    if (__get_cpuid(1, &eax, &ebx, &ecx, &edx)) {
        hw_detected = (ecx & (1 << 20)) ? 1 : 0;  /* SSE 4.2 bit */
    } else {
        hw_detected = 0;
    }
#else
    hw_detected = 0;
#endif

    return (bool)hw_detected;
}

/* ================================================================
 *  Software CRC32C (Slice-by-4)
 * ================================================================ */

static uint32_t crc32c_table[4][256];
static int table_initialized = 0;

static void init_table(void)
{
    if (table_initialized)
        return;

    /* CRC32C polynomial (Castagnoli): 0x1EDC6F41, reflected = 0x82F63B78 */
    const uint32_t poly = 0x82F63B78u;

    for (int i = 0; i < 256; i++) {
        uint32_t crc = (uint32_t)i;
        for (int j = 0; j < 8; j++)
            crc = (crc >> 1) ^ ((crc & 1) ? poly : 0);
        crc32c_table[0][i] = crc;
    }

    for (int i = 0; i < 256; i++) {
        uint32_t crc = crc32c_table[0][i];
        for (int j = 1; j < 4; j++) {
            crc = crc32c_table[0][crc & 0xFF] ^ (crc >> 8);
            crc32c_table[j][i] = crc;
        }
    }

    table_initialized = 1;
}

static uint32_t crc32c_sw(uint32_t crc, const uint8_t *buf, size_t len)
{
    init_table();
    crc = ~crc;

    /* Slice-by-4 for aligned data */
    while (len >= 4) {
        crc ^= *(const uint32_t *)buf;
        crc = crc32c_table[3][(crc      ) & 0xFF] ^
              crc32c_table[2][(crc >>  8) & 0xFF] ^
              crc32c_table[1][(crc >> 16) & 0xFF] ^
              crc32c_table[0][(crc >> 24) & 0xFF];
        buf += 4;
        len -= 4;
    }

    /* Remaining bytes */
    while (len--) {
        crc = crc32c_table[0][(crc ^ *buf++) & 0xFF] ^ (crc >> 8);
    }

    return ~crc;
}

/* ================================================================
 *  Hardware CRC32C (SSE 4.2)
 * ================================================================ */

#if HAS_X86

static uint32_t crc32c_hw(uint32_t crc, const uint8_t *buf, size_t len)
{
    crc = ~crc;

#if defined(__x86_64__) || defined(_M_X64)
    /* 64-bit path: process 8 bytes at a time */
    while (len >= 8) {
        crc = (uint32_t)_mm_crc32_u64((uint64_t)crc,
                                       *(const uint64_t *)buf);
        buf += 8;
        len -= 8;
    }
#endif

    /* 32-bit chunks */
    while (len >= 4) {
        crc = _mm_crc32_u32(crc, *(const uint32_t *)buf);
        buf += 4;
        len -= 4;
    }

    /* Remaining bytes */
    while (len > 0) {
        crc = _mm_crc32_u8(crc, *buf++);
        len--;
    }

    return ~crc;
}

#endif /* HAS_X86 */

/* ================================================================
 *  Public Entry Point
 * ================================================================ */

uint32_t crc32c(uint32_t crc, const void *buf, size_t len)
{
    if (!buf || len == 0)
        return crc;

#if HAS_X86
    if (crc32c_hw_available())
        return crc32c_hw(crc, (const uint8_t *)buf, len);
#endif

    return crc32c_sw(crc, (const uint8_t *)buf, len);
}
