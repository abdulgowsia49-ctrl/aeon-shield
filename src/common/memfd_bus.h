/*
 * Project Aeon-Shield — memfd Shared Memory Bus Header
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

#ifndef AEONSHIELD_MEMFD_BUS_H
#define AEONSHIELD_MEMFD_BUS_H

#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

#define MEMFD_BUS_DEFAULT_SIZE  (64 * 1024 * 1024)  /* 64 MiB */

typedef struct memfd_bus {
    int       fd;               /* memfd file descriptor               */
    void     *base;             /* mmap'd base address                 */
    size_t    size;             /* Total mapped size                   */
    bool      sealed;           /* F_SEAL applied (immutable)          */
    char      name[64];
} memfd_bus_t;

int    memfd_bus_create(memfd_bus_t *bus, const char *name, size_t size);
int    memfd_bus_seal(memfd_bus_t *bus);
int    memfd_bus_send_fd(int unix_sock, const memfd_bus_t *bus);
int    memfd_bus_recv_fd(int unix_sock, memfd_bus_t *bus, size_t expected_size);
void  *memfd_bus_ptr(memfd_bus_t *bus, size_t offset);
void   memfd_bus_destroy(memfd_bus_t *bus);

#ifdef __cplusplus
}
#endif

#endif /* AEONSHIELD_MEMFD_BUS_H */
