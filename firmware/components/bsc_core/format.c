#include "bsc_format.h"
#include <string.h>

_Static_assert(sizeof(bsc_page_header_t) == BSC_HEADER_SIZE, "Seitenkopf");
_Static_assert(sizeof(bsc_imu_sample_t) == 12, "Probe");
_Static_assert(sizeof(bsc_meta_t) == 44, "Meta");
_Static_assert(sizeof(bsc_gnss_t) == 64, "GNSS");
_Static_assert(sizeof(bsc_clock_t) == 24, "Uhr");

uint32_t bsc_crc32(uint32_t crc, const void *data, size_t len)
{
    static const uint32_t table[16] = {
        0x00000000, 0x1db71064, 0x3b6e20c8, 0x26d930ac, 0x76dc4190, 0x6b6b51f4,
        0x4db26158, 0x5005713c, 0xedb88320, 0xf00f9344, 0xd6d6a3e8, 0xcb61b38c,
        0x9b64c2b0, 0x86d3d2d4, 0xa00ae278, 0xbdbdf21c};
    const uint8_t *p = data;
    crc = ~crc;
    while (len--) {
        crc ^= *p++;
        crc = (crc >> 4) ^ table[crc & 15];
        crc = (crc >> 4) ^ table[crc & 15];
    }
    return ~crc;
}

static uint32_t page_crc(const uint8_t *page, uint16_t used)
{
    bsc_page_header_t h;
    memcpy(&h, page, sizeof h);
    h.crc = 0;
    return bsc_crc32(bsc_crc32(0, &h, sizeof h), page + BSC_HEADER_SIZE, used);
}

void bsc_writer_init(bsc_writer_t *w, bool (*emit)(void *, const uint8_t *), void *ctx)
{
    memset(w, 0, sizeof *w);
    w->emit = emit;
    w->ctx = ctx;
}

void bsc_writer_flush(bsc_writer_t *w, uint64_t t_us)
{
    if (!w->used)
        return;
    bsc_page_header_t h = {.magic = BSC_PAGE_MAGIC, .version = BSC_FORMAT_VERSION,
                           .used = w->used, .t_us = t_us};
    memcpy(w->page, &h, sizeof h);
    // Rest nullen: sonst stünden dort Daten der vorigen Seite.
    memset(w->page + BSC_HEADER_SIZE + w->used, 0, BSC_PAYLOAD_SIZE - w->used);
    if (!w->emit(w->ctx, w->page))
        w->dropped++;
    w->used = 0;
}

bool bsc_writer_put(bsc_writer_t *w, bsc_rec_type_t type, const void *a, size_t a_len,
                    const void *b, size_t b_len, uint64_t t_us)
{
    size_t need = sizeof(bsc_rec_header_t) + a_len + b_len;
    if (need > BSC_PAYLOAD_SIZE)
        return false;
    if (w->used + need > BSC_PAYLOAD_SIZE)
        bsc_writer_flush(w, t_us);
    bsc_rec_header_t h = {.type = (uint8_t)type, .len = (uint16_t)(a_len + b_len)};
    uint8_t *p = w->page + BSC_HEADER_SIZE + w->used;
    memcpy(p, &h, sizeof h);
    if (a_len)
        memcpy(p + sizeof h, a, a_len);
    if (b_len)
        memcpy(p + sizeof h + a_len, b, b_len);
    w->used += (uint16_t)need;
    return true;
}

void bsc_page_seal(uint8_t *page, uint32_t session_id, uint32_t seq)
{
    bsc_page_header_t h;
    memcpy(&h, page, sizeof h);
    h.session_id = session_id;
    h.seq = seq;
    memcpy(page, &h, sizeof h);
    h.crc = page_crc(page, h.used);
    memcpy(page, &h, sizeof h);
}

bool bsc_page_valid(const uint8_t *page, uint32_t session_id, uint32_t seq)
{
    bsc_page_header_t h;
    memcpy(&h, page, sizeof h);
    return h.magic == BSC_PAGE_MAGIC && h.version == BSC_FORMAT_VERSION &&
           h.used <= BSC_PAYLOAD_SIZE && h.session_id == session_id && h.seq == seq &&
           h.crc == page_crc(page, h.used);
}
