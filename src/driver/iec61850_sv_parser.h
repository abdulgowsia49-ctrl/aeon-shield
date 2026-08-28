/*
 * Project Aeon-Shield — IEC 61850-9-2 Sampled Values Wire Parser Header
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Zero-copy wire parser for authenticated IEC 61850-9-2 Sampled Values frames.
 * Parses EtherType 0x88BA → SV APDU → per-ASDU sample extraction.
 */

#ifndef AEONSHIELD_IEC61850_SV_PARSER_H
#define AEONSHIELD_IEC61850_SV_PARSER_H

#include <stdint.h>
#include <stdbool.h>

#ifdef __cplusplus
extern "C" {
#endif

/* ---------- IEC 61850-9-2 Constants ---------- */

#define SV_ETHERTYPE              0x88BA
#define SV_MAX_ASDU_PER_APDU     8
#define SV_SAMPLES_PER_ASDU      8    /* 4 voltage + 4 current channels */
#define SV_SVID_MAX_LEN          65
#define SV_HMAC_SHA256_LEN       32

/* ASN.1 Tag values used in SV encoding */
#define SV_TAG_SAV_PDU           0x60
#define SV_TAG_NO_ASDU           0x80
#define SV_TAG_SEQ_ASDU          0xA2
#define SV_TAG_ASDU              0x30
#define SV_TAG_SVID              0x80
#define SV_TAG_DATASET           0x81
#define SV_TAG_SMP_CNT           0x82
#define SV_TAG_CONF_REV          0x83
#define SV_TAG_REFR_TM           0x84
#define SV_TAG_SMP_SYNCH         0x85
#define SV_TAG_SMP_RATE          0x86
#define SV_TAG_SEQ_DATA          0x87
#define SV_TAG_SMP_MOD           0x88

/* ---------- Parsed Structures ---------- */

typedef struct sv_sample {
    int32_t  value;        /* Instantaneous sample value (raw 32-bit)      */
    uint32_t quality;      /* Quality flags per IEC 61850-7-3               */
} sv_sample_t;

typedef struct sv_asdu {
    char        svid[SV_SVID_MAX_LEN];
    uint16_t    smp_cnt;           /* Sample counter                       */
    uint32_t    conf_rev;          /* Configuration revision               */
    uint8_t     smp_synch;         /* Synchronization state                */
    uint16_t    smp_rate;          /* Sample rate (samples/period)          */
    uint8_t     smp_mod;           /* Sample mode                          */
    sv_sample_t samples[SV_SAMPLES_PER_ASDU];
    uint8_t     num_samples;
    bool        valid;
} sv_asdu_t;

typedef struct sv_apdu {
    uint16_t    no_asdu;           /* Number of ASDUs                      */
    sv_asdu_t   asdu[SV_MAX_ASDU_PER_APDU];
    uint64_t    timestamp_ns;      /* Kernel RX timestamp (ns since epoch) */
    uint8_t     src_mac[6];
    uint8_t     dst_mac[6];
    bool        authenticated;     /* True if HMAC verified                */
} sv_apdu_t;

/* ---------- Authentication Context ---------- */

typedef struct sv_auth_ctx {
    uint8_t     hmac_key[32];      /* Pre-shared HMAC-SHA256 key           */
    uint8_t     key_len;
    bool        enabled;
} sv_auth_ctx_t;

/* ---------- Parser API ---------- */

/**
 * Initialize the authentication context with a pre-shared key.
 */
void sv_auth_init(sv_auth_ctx_t *auth, const uint8_t *key, uint8_t key_len);

/**
 * Parse a raw Ethernet frame as an IEC 61850-9-2 SV PDU.
 *
 * @param frame        Pointer to raw Ethernet frame (starting at dst MAC).
 * @param frame_len    Total frame length in bytes.
 * @param auth         Authentication context (NULL to skip auth).
 * @param out          Output parsed APDU structure.
 * @return 0 on success, negative on error:
 *         -1 = not an SV frame (wrong EtherType)
 *         -2 = frame too short
 *         -3 = ASN.1 parse error
 *         -4 = HMAC authentication failure
 */
int sv_parse_frame(const uint8_t *frame, uint32_t frame_len,
                   const sv_auth_ctx_t *auth, sv_apdu_t *out);

/**
 * Extract synchrophasor magnitude and angle from voltage/current samples.
 *
 * @param asdu         Parsed ASDU.
 * @param channel      Channel index (0-3 = voltage, 4-7 = current).
 * @param magnitude    Output magnitude (RMS).
 * @param angle_rad    Output phase angle in radians.
 * @return 0 on success.
 */
int sv_extract_phasor(const sv_asdu_t *asdu, uint8_t channel,
                      double *magnitude, double *angle_rad);

#ifdef __cplusplus
}
#endif

#endif /* AEONSHIELD_IEC61850_SV_PARSER_H */
