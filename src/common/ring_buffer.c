/*
 * Project Aeon-Shield — Two-Tier Ring Buffer Implementation
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Tier 1: 64-slot fast ring with Linux futex wake for sub-10µs dispatch.
 * Tier 2: 16,384-slot bulk ring for high-throughput overflow buffering.
 * All slots verified with CRC32C on read.
 */

#define _GNU_SOURCE
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <linux/futex.h>
#include <sys/syscall.h>
#include <unistd.h>
#include <time.h>

#include "ring_buffer.h"
#include "crc32c.h"

/* ================================================================
 *  Futex Helpers
 * ================================================================ */

static int futex_wait(volatile _Atomic uint32_t *addr, uint32_t expected,
                      const struct timespec *timeout)
{
    return (int)syscall(SYS_futex, addr, FUTEX_WAIT | FUTEX_PRIVATE_FLAG,
                        expected, timeout, NULL, 0);
}

static int futex_wake(volatile _Atomic uint32_t *addr, int count)
{
    return (int)syscall(SYS_futex, addr, FUTEX_WAKE | FUTEX_PRIVATE_FLAG,
                        count, NULL, NULL, 0);
}

/* ================================================================
 *  Initialization
 * ================================================================ */

int ring_bus_init(ring_bus_t *bus)
{
    memset(bus, 0, sizeof(*bus));

    /* Fast ring is inline (stack/heap allocated with the bus struct) */
    atomic_store(&bus->fast.head, 0);
    atomic_store(&bus->fast.tail, 0);
    atomic_store(&bus->fast.futex_word, 0);

    /* Bulk ring: allocate via mmap for huge-page friendliness */
    size_t bulk_bytes = (size_t)BULK_RING_CAPACITY * sizeof(ring_slot_t);
    bus->bulk.slots = mmap(NULL, bulk_bytes,
                           PROT_READ | PROT_WRITE,
                           MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (bus->bulk.slots == MAP_FAILED) {
        perror("[aeon-ring] mmap bulk ring");
        return -errno;
    }

    bus->bulk.capacity = BULK_RING_CAPACITY;
    atomic_store(&bus->bulk.head, 0);
    atomic_store(&bus->bulk.tail, 0);

    return 0;
}

void ring_bus_destroy(ring_bus_t *bus)
{
    if (bus->bulk.slots && bus->bulk.slots != MAP_FAILED) {
        size_t bulk_bytes = (size_t)BULK_RING_CAPACITY * sizeof(ring_slot_t);
        munmap(bus->bulk.slots, bulk_bytes);
        bus->bulk.slots = NULL;
    }
}

/* ================================================================
 *  Producer
 * ================================================================ */

static inline void stamp_crc(ring_slot_t *slot)
{
    /* CRC covers everything except the crc32c field itself */
    slot->crc32c = 0;
    slot->crc32c = crc32c_compute(slot, sizeof(*slot));
}

int ring_bus_produce(ring_bus_t *bus, const ring_slot_t *slot)
{
    ring_slot_t stamped = *slot;
    stamp_crc(&stamped);

    /* Try fast ring first */
    uint64_t head = atomic_load_explicit(&bus->fast.head, memory_order_relaxed);
    uint64_t tail = atomic_load_explicit(&bus->fast.tail, memory_order_acquire);

    if (head - tail < FAST_RING_CAPACITY) {
        bus->fast.slots[head % FAST_RING_CAPACITY] = stamped;
        atomic_store_explicit(&bus->fast.head, head + 1, memory_order_release);

        /* Wake one waiting consumer */
        atomic_fetch_add(&bus->fast.futex_word, 1);
        futex_wake(&bus->fast.futex_word, 1);

        bus->total_produced++;
        return 0;
    }

    /* Fast ring full — spill to bulk ring */
    bus->fast_overflows++;

    uint64_t bhead = atomic_load_explicit(&bus->bulk.head, memory_order_relaxed);
    uint64_t btail = atomic_load_explicit(&bus->bulk.tail, memory_order_acquire);

    if (bhead - btail >= bus->bulk.capacity) {
        bus->bulk_overflows++;
        return -ENOSPC;
    }

    bus->bulk.slots[bhead % bus->bulk.capacity] = stamped;
    atomic_store_explicit(&bus->bulk.head, bhead + 1, memory_order_release);

    bus->total_produced++;
    return 1;  /* 1 = went to bulk ring */
}

/* ================================================================
 *  Consumer
 * ================================================================ */

static inline bool verify_crc(const ring_slot_t *slot)
{
    ring_slot_t copy = *slot;
    uint32_t stored_crc = copy.crc32c;
    copy.crc32c = 0;
    return crc32c_compute(&copy, sizeof(copy)) == stored_crc;
}

int ring_bus_consume_fast(ring_bus_t *bus, ring_slot_t *out, int max_slots)
{
    int consumed = 0;

    while (consumed < max_slots) {
        uint64_t tail = atomic_load_explicit(&bus->fast.tail, memory_order_relaxed);
        uint64_t head = atomic_load_explicit(&bus->fast.head, memory_order_acquire);

        if (tail >= head)
            break;

        ring_slot_t *slot = &bus->fast.slots[tail % FAST_RING_CAPACITY];

        if (!verify_crc(slot)) {
            fprintf(stderr, "[aeon-ring] CRC32C mismatch on fast ring slot %lu\n",
                    (unsigned long)tail);
            /* Skip corrupted slot */
            atomic_store_explicit(&bus->fast.tail, tail + 1, memory_order_release);
            continue;
        }

        out[consumed++] = *slot;
        atomic_store_explicit(&bus->fast.tail, tail + 1, memory_order_release);
    }

    return consumed;
}

int ring_bus_consume_bulk(ring_bus_t *bus, ring_slot_t *out, int max_slots)
{
    int consumed = 0;

    while (consumed < max_slots) {
        uint64_t tail = atomic_load_explicit(&bus->bulk.tail, memory_order_relaxed);
        uint64_t head = atomic_load_explicit(&bus->bulk.head, memory_order_acquire);

        if (tail >= head)
            break;

        ring_slot_t *slot = &bus->bulk.slots[tail % bus->bulk.capacity];

        if (!verify_crc(slot)) {
            fprintf(stderr, "[aeon-ring] CRC32C mismatch on bulk ring slot %lu\n",
                    (unsigned long)tail);
            atomic_store_explicit(&bus->bulk.tail, tail + 1, memory_order_release);
            continue;
        }

        out[consumed++] = *slot;
        atomic_store_explicit(&bus->bulk.tail, tail + 1, memory_order_release);
    }

    return consumed;
}

/* ================================================================
 *  Wait / Wake
 * ================================================================ */

int ring_bus_wait(ring_bus_t *bus, uint32_t timeout_ms)
{
    uint32_t current = atomic_load(&bus->fast.futex_word);

    struct timespec ts = {
        .tv_sec  = timeout_ms / 1000,
        .tv_nsec = (timeout_ms % 1000) * 1000000L,
    };

    int ret = futex_wait(&bus->fast.futex_word, current, &ts);
    if (ret < 0 && errno == ETIMEDOUT)
        return -ETIMEDOUT;
    return 0;
}

void ring_bus_wake(ring_bus_t *bus)
{
    atomic_fetch_add(&bus->fast.futex_word, 1);
    futex_wake(&bus->fast.futex_word, INT32_MAX);
}
