/*
 * Project Aeon-Shield — BPF CO-RE XDP Program for SV Frame Filtering
 * SPDX-License-Identifier: GPL-2.0-only
 *
 * XDP BPF program that filters IEC 61850-9-2 Sampled Values frames
 * (EtherType 0x88BA) and passes them to AF_XDP. All other traffic
 * is forwarded to the kernel network stack.
 *
 * Compile: clang -O2 -g -target bpf -c bpf_sv_filter.bpf.c -o bpf_sv_filter.bpf.o
 */

#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_endian.h>
#include <bpf/bpf_core_read.h>

/* IEC 61850-9-2 Sampled Values EtherType */
#define ETH_P_SV   0x88BA
#define ETH_P_VLAN 0x8100

/* ================================================================
 *  BPF Maps
 * ================================================================ */

/* XSK (AF_XDP socket) map — one entry per RX queue */
struct {
    __uint(type, BPF_MAP_TYPE_XSKMAP);
    __uint(max_entries, 64);
    __type(key, __u32);
    __type(value, __u32);
} xsks_map SEC(".maps");

/* Per-CPU counters for observability */
struct sv_stats {
    __u64 sv_frames;        /* Total SV frames matched                    */
    __u64 sv_bytes;         /* Total SV bytes                             */
    __u64 non_sv_frames;    /* Frames passed to kernel stack              */
    __u64 vlan_sv_frames;   /* SV frames inside 802.1Q VLAN tags          */
    __u64 malformed;        /* Frames too short for Ethernet header        */
};

struct {
    __uint(type, BPF_MAP_TYPE_PERCPU_ARRAY);
    __uint(max_entries, 1);
    __type(key, __u32);
    __type(value, struct sv_stats);
} sv_stats_map SEC(".maps");

/* Optional: per-source MAC allow-list for authenticated MUs */
struct {
    __uint(type, BPF_MAP_TYPE_HASH);
    __uint(max_entries, 256);
    __type(key, __u8[6]);    /* Source MAC address */
    __type(value, __u8);     /* 1 = allowed */
} sv_allowlist SEC(".maps");

/* ================================================================
 *  XDP Program
 * ================================================================ */

SEC("xdp")
int xdp_sv_filter(struct xdp_md *ctx)
{
    void *data     = (void *)(long)ctx->data;
    void *data_end = (void *)(long)ctx->data_end;

    /* Statistics key */
    __u32 stats_key = 0;
    struct sv_stats *stats = bpf_map_lookup_elem(&sv_stats_map, &stats_key);
    if (!stats)
        return XDP_PASS;

    /* Validate Ethernet header bounds */
    struct ethhdr *eth = data;
    if ((void *)(eth + 1) > data_end) {
        __sync_fetch_and_add(&stats->malformed, 1);
        return XDP_PASS;
    }

    __u16 eth_proto = bpf_ntohs(eth->h_proto);
    __u32 hdr_size = sizeof(struct ethhdr);

    /* Handle 802.1Q VLAN tag */
    if (eth_proto == ETH_P_VLAN) {
        struct vlan_hdr {
            __be16 h_vlan_TCI;
            __be16 h_vlan_encapsulated_proto;
        } *vhdr;

        vhdr = (void *)eth + sizeof(struct ethhdr);
        if ((void *)(vhdr + 1) > data_end) {
            __sync_fetch_and_add(&stats->malformed, 1);
            return XDP_PASS;
        }

        eth_proto = bpf_ntohs(vhdr->h_vlan_encapsulated_proto);
        hdr_size += sizeof(*vhdr);

        if (eth_proto == ETH_P_SV)
            __sync_fetch_and_add(&stats->vlan_sv_frames, 1);
    }

    /* Filter for SV EtherType */
    if (eth_proto != ETH_P_SV) {
        __sync_fetch_and_add(&stats->non_sv_frames, 1);
        return XDP_PASS;
    }

    /* Optional: check source MAC against allow-list */
    __u8 *allowed = bpf_map_lookup_elem(&sv_allowlist, eth->h_source);
    if (!allowed) {
        /*
         * If the allow-list is empty (no entries), pass all SV frames.
         * If populated, drop frames from unknown sources.
         * We check map size via a sentinel key approach:
         * an entry with all-zeros MAC means "allow-list is active".
         */
        __u8 sentinel_mac[6] = {0};
        __u8 *list_active = bpf_map_lookup_elem(&sv_allowlist, sentinel_mac);
        if (list_active) {
            /* Allow-list is active but this MAC is not in it — drop */
            return XDP_DROP;
        }
        /* Allow-list empty = promiscuous mode, pass through */
    }

    /* Validate minimum SV frame length: header + APPID(2) + Length(2) + Res(4) */
    if (data + hdr_size + 8 > data_end) {
        __sync_fetch_and_add(&stats->malformed, 1);
        return XDP_PASS;
    }

    /* Update statistics */
    __u64 frame_len = (__u64)(data_end - data);
    __sync_fetch_and_add(&stats->sv_frames, 1);
    __sync_fetch_and_add(&stats->sv_bytes, frame_len);

    /* Redirect to AF_XDP socket on the same RX queue */
    __u32 rx_queue = ctx->rx_queue_index;
    int ret = bpf_redirect_map(&xsks_map, rx_queue, XDP_PASS);

    return ret;
}

/* ================================================================
 *  Fallback: TC (Traffic Control) classifier for non-XDP NICs
 * ================================================================ */

SEC("tc")
int tc_sv_filter(struct __sk_buff *skb)
{
    void *data     = (void *)(long)skb->data;
    void *data_end = (void *)(long)skb->data_end;

    struct ethhdr *eth = data;
    if ((void *)(eth + 1) > data_end)
        return 0; /* TC_ACT_OK — pass */

    __u16 eth_proto = bpf_ntohs(eth->h_proto);

    /* Handle VLAN */
    if (eth_proto == ETH_P_VLAN) {
        if (data + sizeof(struct ethhdr) + 4 > data_end)
            return 0;
        __u16 *vlan_proto = data + sizeof(struct ethhdr) + 2;
        if ((void *)(vlan_proto + 1) > data_end)
            return 0;
        eth_proto = bpf_ntohs(*vlan_proto);
    }

    if (eth_proto == ETH_P_SV) {
        /* Mark SV frames with a high-priority class for userspace pickup */
        skb->priority = 7;
        return 7; /* TC_ACT_PIPE — forward to next filter */
    }

    return 0; /* TC_ACT_OK */
}

char _license[] SEC("license") = "GPL";
__u32 _version SEC("version") = 1;
