/*
 * Project Aeon-Shield — memfd Shared Memory Bus Implementation
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Creates sealed shared memory regions via memfd_create and
 * transfers file descriptors over Unix sockets using SCM_RIGHTS.
 */

#define _GNU_SOURCE
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <linux/memfd.h>

#include "memfd_bus.h"

/* ================================================================
 *  Create
 * ================================================================ */

int memfd_bus_create(memfd_bus_t *bus, const char *name, size_t size)
{
    memset(bus, 0, sizeof(*bus));
    strncpy(bus->name, name ? name : "aeonshield", sizeof(bus->name) - 1);
    bus->size = size > 0 ? size : MEMFD_BUS_DEFAULT_SIZE;

    bus->fd = (int)syscall(__NR_memfd_create, bus->name,
                           MFD_CLOEXEC | MFD_ALLOW_SEALING);
    if (bus->fd < 0) {
        perror("[aeon-memfd] memfd_create");
        return -errno;
    }

    if (ftruncate(bus->fd, (off_t)bus->size) < 0) {
        perror("[aeon-memfd] ftruncate");
        close(bus->fd);
        return -errno;
    }

    bus->base = mmap(NULL, bus->size, PROT_READ | PROT_WRITE,
                     MAP_SHARED, bus->fd, 0);
    if (bus->base == MAP_FAILED) {
        perror("[aeon-memfd] mmap");
        close(bus->fd);
        return -errno;
    }

    bus->sealed = false;
    fprintf(stderr, "[aeon-memfd] Created '%s' fd=%d size=%zu\n",
            bus->name, bus->fd, bus->size);
    return 0;
}

/* ================================================================
 *  Seal (make immutable)
 * ================================================================ */

int memfd_bus_seal(memfd_bus_t *bus)
{
    if (bus->sealed)
        return 0;

    int seals = F_SEAL_SHRINK | F_SEAL_GROW | F_SEAL_SEAL;
    if (fcntl(bus->fd, F_ADD_SEALS, seals) < 0) {
        perror("[aeon-memfd] F_ADD_SEALS");
        return -errno;
    }

    /* Remap as read-only */
    munmap(bus->base, bus->size);
    bus->base = mmap(NULL, bus->size, PROT_READ, MAP_SHARED, bus->fd, 0);
    if (bus->base == MAP_FAILED)
        return -errno;

    bus->sealed = true;
    return 0;
}

/* ================================================================
 *  SCM_RIGHTS: Send FD over Unix socket
 * ================================================================ */

int memfd_bus_send_fd(int unix_sock, const memfd_bus_t *bus)
{
    struct msghdr msg = {0};
    struct iovec  iov;
    char          buf[1] = {'F'};  /* Dummy payload */

    /* Ancillary data for SCM_RIGHTS */
    union {
        char    buf[CMSG_SPACE(sizeof(int))];
        struct cmsghdr align;
    } cmsg_buf;

    iov.iov_base = buf;
    iov.iov_len  = 1;

    msg.msg_iov        = &iov;
    msg.msg_iovlen     = 1;
    msg.msg_control    = cmsg_buf.buf;
    msg.msg_controllen = sizeof(cmsg_buf.buf);

    struct cmsghdr *cmsg = CMSG_FIRSTHDR(&msg);
    cmsg->cmsg_level = SOL_SOCKET;
    cmsg->cmsg_type  = SCM_RIGHTS;
    cmsg->cmsg_len   = CMSG_LEN(sizeof(int));
    memcpy(CMSG_DATA(cmsg), &bus->fd, sizeof(int));

    ssize_t n = sendmsg(unix_sock, &msg, 0);
    if (n < 0) {
        perror("[aeon-memfd] sendmsg SCM_RIGHTS");
        return -errno;
    }

    return 0;
}

/* ================================================================
 *  SCM_RIGHTS: Receive FD over Unix socket
 * ================================================================ */

int memfd_bus_recv_fd(int unix_sock, memfd_bus_t *bus, size_t expected_size)
{
    struct msghdr msg = {0};
    struct iovec  iov;
    char          buf[1];

    union {
        char    buf[CMSG_SPACE(sizeof(int))];
        struct cmsghdr align;
    } cmsg_buf;

    iov.iov_base = buf;
    iov.iov_len  = 1;

    msg.msg_iov        = &iov;
    msg.msg_iovlen     = 1;
    msg.msg_control    = cmsg_buf.buf;
    msg.msg_controllen = sizeof(cmsg_buf.buf);

    ssize_t n = recvmsg(unix_sock, &msg, 0);
    if (n < 0) {
        perror("[aeon-memfd] recvmsg SCM_RIGHTS");
        return -errno;
    }

    struct cmsghdr *cmsg = CMSG_FIRSTHDR(&msg);
    if (!cmsg || cmsg->cmsg_level != SOL_SOCKET ||
        cmsg->cmsg_type != SCM_RIGHTS) {
        return -EPROTO;
    }

    memset(bus, 0, sizeof(*bus));
    memcpy(&bus->fd, CMSG_DATA(cmsg), sizeof(int));
    bus->size = expected_size > 0 ? expected_size : MEMFD_BUS_DEFAULT_SIZE;

    bus->base = mmap(NULL, bus->size, PROT_READ, MAP_SHARED, bus->fd, 0);
    if (bus->base == MAP_FAILED) {
        close(bus->fd);
        return -errno;
    }

    bus->sealed = true;
    return 0;
}

/* ================================================================
 *  Access & Cleanup
 * ================================================================ */

void *memfd_bus_ptr(memfd_bus_t *bus, size_t offset)
{
    if (offset >= bus->size)
        return NULL;
    return (char *)bus->base + offset;
}

void memfd_bus_destroy(memfd_bus_t *bus)
{
    if (bus->base && bus->base != MAP_FAILED) {
        munmap(bus->base, bus->size);
        bus->base = NULL;
    }
    if (bus->fd >= 0) {
        close(bus->fd);
        bus->fd = -1;
    }
}
