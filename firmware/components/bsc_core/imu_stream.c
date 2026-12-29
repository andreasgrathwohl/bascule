#include "bsc_imu_stream.h"
#include <string.h>

enum { TAG_GYRO = 0x01, TAG_ACC = 0x02, TAG_TIME = 0x04, TAG_HIGH_G = 0x1d };
enum { HAVE_GYRO = 1, HAVE_ACC = 2, HAVE_HG = 4, HAVE_TIME = 8 };

void bsc_fifo_init(bsc_fifo_t *f, float ticks_per_sample)
{
    void (*sample)(void *, uint32_t, const bsc_imu_sample_t *, const int16_t *) = f->sample;
    void (*lost)(void *, uint32_t, uint32_t) = f->lost;
    void *ctx = f->ctx;
    memset(f, 0, sizeof *f);
    f->sample = sample;
    f->lost = lost;
    f->ctx = ctx;
    f->ticks_per_sample = ticks_per_sample;
}

static void close_slot(bsc_fifo_t *f)
{
    if (!f->slot_open)
        return;
    f->slot_open = false;
    if (f->have & HAVE_TIME) {
        if (f->have_ts) {
            uint32_t ticks = f->cur_ticks - f->last_ts_ticks; // Überlauf gewollt
            uint32_t expected = (uint32_t)((float)ticks / f->ticks_per_sample + 0.5f);
            uint32_t seen = f->next_index - f->last_ts_index;
            if (expected > seen) {
                if (f->lost)
                    f->lost(f->ctx, f->next_index, expected - seen);
                f->next_index += expected - seen;
            }
        }
        f->have_ts = true;
        f->last_ts_index = f->next_index;
        f->last_ts_ticks = f->cur_ticks;
    }
    if ((f->have & (HAVE_GYRO | HAVE_ACC)) == (HAVE_GYRO | HAVE_ACC)) {
        f->sample(f->ctx, f->next_index, &f->cur, f->have & HAVE_HG ? f->cur_hg : NULL);
        f->next_index++;
    } else if (f->have & (HAVE_GYRO | HAVE_ACC)) {
        // Halbe Probe: als fehlend zählen statt mit alten Werten füllen.
        if (f->lost)
            f->lost(f->ctx, f->next_index, 1);
        f->next_index++;
    }
}

void bsc_fifo_word(bsc_fifo_t *f, uint8_t tag, uint8_t cnt, const uint8_t data[6])
{
    uint8_t bit;
    switch (tag) {
    case TAG_GYRO: bit = HAVE_GYRO; break;
    case TAG_ACC: bit = HAVE_ACC; break;
    case TAG_HIGH_G: bit = HAVE_HG; break;
    case TAG_TIME: bit = HAVE_TIME; break;
    default: return;
    }
    if (f->slot_open && (cnt != f->slot_cnt || (f->have & bit)))
        close_slot(f);
    if (!f->slot_open) {
        f->slot_open = true;
        f->slot_cnt = cnt;
        f->have = 0;
    }
    f->have |= bit;
    if (tag == TAG_GYRO)
        memcpy(f->cur.gyro, data, 6);
    else if (tag == TAG_ACC)
        memcpy(f->cur.acc, data, 6);
    else if (tag == TAG_HIGH_G)
        memcpy(f->cur_hg, data, 6);
    else
        memcpy(&f->cur_ticks, data, 4);
}

void bsc_fifo_flush(bsc_fifo_t *f) { close_slot(f); }

void bsc_fifo_restart(bsc_fifo_t *f, uint32_t missing)
{
    f->slot_open = f->have_ts = false; // der Zeittakt des Sensors beginnt von vorn
    if (missing && f->lost)
        f->lost(f->ctx, f->next_index, missing);
    f->next_index += missing;
}

void bsc_packer_init(bsc_packer_t *p, bsc_writer_t *out)
{
    memset(p, 0, sizeof *p);
    p->out = out;
}

static void put_block(bsc_packer_t *p, uint64_t now)
{
    if (!p->block_n)
        return;
    bsc_block_t b = {.first_index = p->block_first, .count = p->block_n};
    bsc_writer_put(p->out, BSC_REC_IMU, &b, sizeof b, p->block, p->block_n * sizeof p->block[0], now);
    p->block_n = 0;
}

static void put_hg(bsc_packer_t *p, uint64_t now)
{
    if (!p->hg_n)
        return;
    bsc_block_t b = {.first_index = p->hg_first, .count = p->hg_n};
    bsc_writer_put(p->out, BSC_REC_HIGH_G, &b, sizeof b, p->hg, p->hg_n * sizeof p->hg[0], now);
    p->hg_n = 0;
}

static void add_hg(bsc_packer_t *p, uint32_t index, const int16_t *hg, uint64_t now)
{
    if (p->hg_n && (index != p->hg_first + p->hg_n || p->hg_n == BSC_IMU_BLOCK * 2))
        put_hg(p, now);
    if (!p->hg_n)
        p->hg_first = index;
    memcpy(p->hg[p->hg_n++], hg, 6);
}

void bsc_packer_sample(bsc_packer_t *p, uint32_t index, const bsc_imu_sample_t *s, const int16_t *hg, uint64_t now)
{
    if (p->block_n && (index != p->block_first + p->block_n || p->block_n == BSC_IMU_BLOCK))
        put_block(p, now);
    if (!p->block_n)
        p->block_first = index;
    p->block[p->block_n++] = *s;

    if (!hg)
        return;
    bool hit = false;
    for (int a = 0; a < 3; a++)
        hit |= s->acc[a] > BSC_HG_TRIGGER_LSB || s->acc[a] < -BSC_HG_TRIGGER_LSB;
    if (hit) {
        // Vorlauf aus dem Ringpuffer, ältester zuerst.
        uint32_t n = p->ring_n < BSC_HG_CONTEXT ? p->ring_n : BSC_HG_CONTEXT;
        for (uint32_t k = p->ring_n - n; k != p->ring_n; k++)
            add_hg(p, p->ring_index[k % BSC_HG_CONTEXT], p->ring[k % BSC_HG_CONTEXT], now);
        p->ring_n = 0;
        p->hg_tail = BSC_HG_CONTEXT + 1;
    }
    if (p->hg_tail) {
        add_hg(p, index, hg, now);
        if (!--p->hg_tail)
            put_hg(p, now);
    } else {
        memcpy(p->ring[p->ring_n % BSC_HG_CONTEXT], hg, 6);
        p->ring_index[p->ring_n % BSC_HG_CONTEXT] = index;
        p->ring_n++;
    }
}

void bsc_packer_flush(bsc_packer_t *p, uint64_t now)
{
    put_block(p, now);
    put_hg(p, now);
    p->hg_tail = 0;
}
