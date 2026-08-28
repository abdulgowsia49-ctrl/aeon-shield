/*
 * Project Aeon-Shield — IEC 61850-9-2 Sampled Values Wire Parser
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Zero-copy wire parser for authenticated IEC 61850-9-2 SV frames.
 * Handles EtherType 0x88BA → ASN.1 BER SV APDU → per-ASDU extraction.
 * HMAC-SHA256 authentication via OpenSSL.
 */

#define _GNU_SOURCE
#include <string.h>
#include <math.h>
#include <arpa/inet.h>
#include <openssl/hmac.h>
#include <openssl/evp.h>

#include "iec61850_sv_parser.h"

/* ================================================================
 *  BER / ASN.1 Helpers
 * ================================================================ */

static inline int ber_decode_length(const uint8_t *buf, uint32_t buf_len,
                                    uint32_t *offset, uint32_t *length)
{
    if (*offset >= buf_len)
        return -3;

    uint8_t first = buf[(*offset)++];
    if (first < 0x80) {
        *length = first;
        return 0;
    }

    uint8_t num_bytes = first & 0x7F;
    if (num_bytes == 0 || num_bytes > 4 || *offset + num_bytes > buf_len)
        return -3;

    *length = 0;
    for (uint8_t i = 0; i < num_bytes; i++)
        *length = (*length << 8) | buf[(*offset)++];

    return 0;
}

static inline int ber_expect_tag(const uint8_t *buf, uint32_t buf_len,
                                 uint32_t *offset, uint8_t expected_tag,
                                 uint32_t *content_len)
{
    if (*offset >= buf_len)
        return -3;
    if (buf[(*offset)++] != expected_tag)
        return -3;
    return ber_decode_length(buf, buf_len, offset, content_len);
}

/* ================================================================
 *  Authentication
 * ================================================================ */

void sv_auth_init(sv_auth_ctx_t *auth, const uint8_t *key, uint8_t key_len)
{
    memset(auth, 0, sizeof(*auth));
    if (key && key_len > 0) {
        uint8_t copy_len = (key_len > 32) ? 32 : key_len;
        memcpy(auth->hmac_key, key, copy_len);
        auth->key_len = copy_len;
        auth->enabled = true;
    }
}

static int sv_verify_hmac(const uint8_t *frame, uint32_t frame_len,
                          const sv_auth_ctx_t *auth)
{
    if (frame_len <= SV_HMAC_SHA256_LEN)
        return -4;

    uint32_t data_len = frame_len - SV_HMAC_SHA256_LEN;
    const uint8_t *received_mac = frame + data_len;

    uint8_t computed_mac[SV_HMAC_SHA256_LEN];
    unsigned int mac_len = SV_HMAC_SHA256_LEN;

    HMAC(EVP_sha256(), auth->hmac_key, auth->key_len,
         frame, data_len, computed_mac, &mac_len);

    if (CRYPTO_memcmp(computed_mac, received_mac, SV_HMAC_SHA256_LEN) != 0)
        return -4;

    return 0;
}

/* ================================================================
 *  ASDU Parser
 * ================================================================ */

static int parse_asdu(const uint8_t *buf, uint32_t buf_len,
                      uint32_t *offset, sv_asdu_t *asdu)
{
    uint32_t asdu_len;
    int ret = ber_expect_tag(buf, buf_len, offset, SV_TAG_ASDU, &asdu_len);
    if (ret)
        return ret;

    uint32_t asdu_end = *offset + asdu_len;
    if (asdu_end > buf_len)
        return -3;

    memset(asdu, 0, sizeof(*asdu));

    while (*offset < asdu_end) {
        uint8_t tag = buf[(*offset)++];
        uint32_t tlen;
        ret = ber_decode_length(buf, buf_len, offset, &tlen);
        if (ret)
            return ret;
        if (*offset + tlen > asdu_end)
            return -3;

        switch (tag) {
        case SV_TAG_SVID: {
            uint32_t copy_len = (tlen < SV_SVID_MAX_LEN - 1) ? tlen : SV_SVID_MAX_LEN - 1;
            memcpy(asdu->svid, buf + *offset, copy_len);
            asdu->svid[copy_len] = '\0';
            break;
        }

        case SV_TAG_SMP_CNT:
            if (tlen == 2)
                asdu->smp_cnt = (uint16_t)((buf[*offset] << 8) | buf[*offset + 1]);
            break;

        case SV_TAG_CONF_REV:
            if (tlen == 4) {
                asdu->conf_rev = (uint32_t)(
                    (buf[*offset]     << 24) |
                    (buf[*offset + 1] << 16) |
                    (buf[*offset + 2] <<  8) |
                     buf[*offset + 3]);
            }
            break;

        case SV_TAG_SMP_SYNCH:
            if (tlen == 1)
                asdu->smp_synch = buf[*offset];
            break;

        case SV_TAG_SMP_RATE:
            if (tlen == 2)
                asdu->smp_rate = (uint16_t)((buf[*offset] << 8) | buf[*offset + 1]);
            break;

        case SV_TAG_SMP_MOD:
            if (tlen == 1)
                asdu->smp_mod = buf[*offset];
            break;

        case SV_TAG_SEQ_DATA: {
            /* Each sample = 4 bytes value + 4 bytes quality = 8 bytes */
            uint8_t num = (tlen / 8 > SV_SAMPLES_PER_ASDU)
                          ? SV_SAMPLES_PER_ASDU : (uint8_t)(tlen / 8);
            for (uint8_t i = 0; i < num; i++) {
                uint32_t base = *offset + i * 8;
                asdu->samples[i].value = (int32_t)(
                    (buf[base]     << 24) |
                    (buf[base + 1] << 16) |
                    (buf[base + 2] <<  8) |
                     buf[base + 3]);
                asdu->samples[i].quality = (uint32_t)(
                    (buf[base + 4] << 24) |
                    (buf[base + 5] << 16) |
                    (buf[base + 6] <<  8) |
                     buf[base + 7]);
            }
            asdu->num_samples = num;
            break;
        }

        default:
            /* Skip unknown tags gracefully */
            break;
        }

        *offset += tlen;
    }

    asdu->valid = (asdu->num_samples > 0);
    return 0;
}

/* ================================================================
 *  Frame Parser (Public)
 * ================================================================ */

int sv_parse_frame(const uint8_t *frame, uint32_t frame_len,
                   const sv_auth_ctx_t *auth, sv_apdu_t *out)
{
    /* Minimum: 14 (Ethernet) + 2 (APPID) + 2 (Length) + 2 (Reserved) + 2 (Reserved) = 22 */
    if (frame_len < 22)
        return -2;

    memset(out, 0, sizeof(*out));

    /* Parse Ethernet header */
    memcpy(out->dst_mac, frame, 6);
    memcpy(out->src_mac, frame + 6, 6);

    uint16_t ethertype = (uint16_t)((frame[12] << 8) | frame[13]);

    /* Handle 802.1Q VLAN tag */
    uint32_t offset = 14;
    if (ethertype == 0x8100) {
        if (frame_len < 26)
            return -2;
        ethertype = (uint16_t)((frame[16] << 8) | frame[17]);
        offset = 18;
    }

    if (ethertype != SV_ETHERTYPE)
        return -1;

    /* SV Protocol Header: APPID(2) + Length(2) + Reserved1(2) + Reserved2(2) */
    if (offset + 8 > frame_len)
        return -2;

    /* uint16_t appid = (uint16_t)((frame[offset] << 8) | frame[offset + 1]); */
    uint16_t sv_length = (uint16_t)((frame[offset + 2] << 8) | frame[offset + 3]);
    offset += 8;

    /* Verify authentication if enabled */
    if (auth && auth->enabled) {
        int auth_ret = sv_verify_hmac(frame, frame_len, auth);
        out->authenticated = (auth_ret == 0);
        if (auth_ret != 0)
            return auth_ret;
    } else {
        out->authenticated = false;
    }

    /* Parse SV APDU (savPdu) */
    uint32_t pdu_len;
    int ret = ber_expect_tag(frame, frame_len, &offset, SV_TAG_SAV_PDU, &pdu_len);
    if (ret)
        return ret;

    uint32_t pdu_end = offset + pdu_len;
    if (pdu_end > frame_len)
        return -3;

    /* noASDU */
    uint32_t no_asdu_len;
    ret = ber_expect_tag(frame, frame_len, &offset, SV_TAG_NO_ASDU, &no_asdu_len);
    if (ret)
        return ret;
    if (no_asdu_len == 1)
        out->no_asdu = frame[offset];
    else if (no_asdu_len == 2)
        out->no_asdu = (uint16_t)((frame[offset] << 8) | frame[offset + 1]);
    offset += no_asdu_len;

    if (out->no_asdu > SV_MAX_ASDU_PER_APDU)
        out->no_asdu = SV_MAX_ASDU_PER_APDU;

    /* Sequence of ASDU */
    uint32_t seq_len;
    ret = ber_expect_tag(frame, frame_len, &offset, SV_TAG_SEQ_ASDU, &seq_len);
    if (ret)
        return ret;

    for (uint16_t i = 0; i < out->no_asdu && offset < pdu_end; i++) {
        ret = parse_asdu(frame, frame_len, &offset, &out->asdu[i]);
        if (ret)
            return ret;
    }

    (void)sv_length;
    return 0;
}

/* ================================================================
 *  Phasor Extraction
 * ================================================================ */

int sv_extract_phasor(const sv_asdu_t *asdu, uint8_t channel,
                      double *magnitude, double *angle_rad)
{
    if (!asdu || channel >= asdu->num_samples || !magnitude || !angle_rad)
        return -1;

    /*
     * IEC 61850-9-2LE convention: samples are instantaneous values.
     * For synchrophasor extraction, a DFT over one nominal cycle is required.
     * Here we provide a single-sample approximation scaled per the
     * MU (Merging Unit) nominal scaling factor.
     *
     * Voltage channels (0-3): scale factor 0.01 V / bit
     * Current channels (4-7): scale factor 0.001 A / bit
     */
    double scale = (channel < 4) ? 0.01 : 0.001;
    double raw = (double)asdu->samples[channel].value * scale;

    *magnitude = fabs(raw);

    /* Phase angle estimation from sample counter position within cycle.
     * Assumes 80 samples/cycle (4000 Hz @ 50 Hz nominal). */
    uint16_t smp_per_cycle = (asdu->smp_rate > 0) ? asdu->smp_rate : 80;
    uint16_t pos = asdu->smp_cnt % smp_per_cycle;
    *angle_rad = 2.0 * M_PI * (double)pos / (double)smp_per_cycle;

    return 0;
}
