/*
 * Project Aeon-Shield — Two-Tier Ring Buffer Header
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

#ifndef AEONSHIELD_RING_BUFFER_H
#define AEONSHIELD_RING_BUFFER_H

#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdatomic.h>

#ifdef __cplusplus
extern "C" {
#endif

/* ---------- Telemetry Slot ---------- */

#define RING_SLOT_PAYLOAD_SIZE  240

typedef struct ring_slot {
    uint64_t  timestamp_ns;
    uint32_t  domain_id;
    uint32_t  crc32c;
    uint8_t   payload[RING_SLOT_PAYLOAD_SIZE];
} __attribute__((aligned(64))) ring_slot_t;

_Static_assert(sizeof(ring_slot_t) == 256, "ring_slot_t must be 256 bytes");

/* ---------- Tier 1: Fast Ring (64 slots, futex wake) ---------- */

#define FAST_RING_CAPACITY  64

typedef struct fast_ring {
    ring_slot_t      slots[FAST_RING_CAPACITY];
    _Atomic uint64_t head;         /* Producer write index */
    _Atomic uint64_t tail;         /* Consumer read index  */
    _Atomic uint32_t futex_word;   /* Linux futex for wake */
} __attribute__((aligned(4096))) fast_ring_t;

/* ---------- Tier 2: Bulk Ring (16384 slots) ---------- */

#define BULK_RING_CAPACITY  16384

typedef struct bulk_ring {
    ring_slot_t      *slots;       /* mmap'd or heap-allocated */
    _Atomic uint64_t  head;
    _Atomic uint64_t  tail;
    uint32_t          capacity;
} bulk_ring_t;

/* ---------- Two-Tier Bus ---------- */

typedef struct ring_bus {
    fast_ring_t  fast;
    bulk_ring_t  bulk;
    uint64_t     fast_overflows;   /* Spills from fast → bulk */
    uint64_t     bulk_overflows;   /* Drops (bulk full)       */
    uint64_t     total_produced;
} ring_bus_t;

/* ---------- API ---------- */

int  ring_bus_init(ring_bus_t *bus);
void ring_bus_destroy(ring_bus_t *bus);

/* Producer: write to fast ring, spill to bulk on full */
int  ring_bus_produce(ring_bus_t *bus, const ring_slot_t *slot);

/* Consumer: drain fast ring (returns count) */
int  ring_bus_consume_fast(ring_bus_t *bus, ring_slot_t *out, int max_slots);

/* Consumer: drain bulk ring */
int  ring_bus_consume_bulk(ring_bus_t *bus, ring_slot_t *out, int max_slots);

/* Wait for data on the fast ring (Linux futex-based) */
int  ring_bus_wait(ring_bus_t *bus, uint32_t timeout_ms);

/* Wake all waiters on the fast ring */
void ring_bus_wake(ring_bus_t *bus);

#ifdef __cplusplus
}
#endif

#endif /* AEONSHIELD_RING_BUFFER_H */
