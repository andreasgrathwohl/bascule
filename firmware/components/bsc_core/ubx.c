#include "bsc_ubx.h"
#include <string.h>

static void sum(uint8_t *a, uint8_t *b, uint8_t v)
{
    *a = (uint8_t)(*a + v);
    *b = (uint8_t)(*b + *a);
}

bool bsc_ubx_byte(bsc_ubx_t *u, uint8_t c)
{
    if (u->state >= 2 && u->state <= 6)
        sum(&u->ck_a, &u->ck_b, c);
    switch (u->state) {
    case 0: u->state = c == 0xb5; break;
    case 1:
        u->state = c == 0x62 ? 2 : c == 0xb5;
        u->ck_a = u->ck_b = 0;
        break;
    case 2: u->cls = c; u->state = 3; break;
    case 3: u->id = c; u->state = 4; break;
    case 4: u->len = c; u->state = 5; break;
    case 5:
        u->len |= (uint16_t)(c << 8);
        u->pos = 0;
        // Zu lange Nachrichten nicht abwarten, sondern neu aufsetzen.
        u->state = u->len > sizeof u->payload ? 0 : u->len ? 6 : 7;
        break;
    case 6:
        u->payload[u->pos++] = c;
        if (u->pos == u->len)
            u->state = 7;
        break;
    case 7:
        u->state = c == u->ck_a ? 8 : 0;
        u->bad += !u->state;
        break;
    default:
        u->state = 0;
        if (c == u->ck_b)
            return true;
        u->bad++;
    }
    return false;
}

int64_t bsc_unix_from_utc(int y, int m, int d, int hh, int mm, int ss)
{
    y -= m <= 2;
    int era = y / 400;
    int yoe = y - era * 400;
    int doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
    int doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    return ((int64_t)era * 146097 + doe - 719468) * 86400 + hh * 3600 + mm * 60 + ss;
}

static uint32_t u32(const uint8_t *p) { uint32_t v; memcpy(&v, p, 4); return v; }
static int32_t i32(const uint8_t *p) { int32_t v; memcpy(&v, p, 4); return v; }

bool bsc_ubx_pvt(const bsc_ubx_t *u, bsc_gnss_t *o)
{
    const uint8_t *p = u->payload;
    if (u->cls != 0x01 || u->id != 0x07 || u->len != 92)
        return false;
    memset(o, 0, sizeof *o);
    o->itow_ms = u32(p);
    // Datum, Uhrzeit und "vollständig aufgelöst" müssen gelten.
    if ((p[11] & 7) == 7)
        o->unix_s = (uint32_t)bsc_unix_from_utc(p[4] | p[5] << 8, p[6], p[7], p[8], p[9], p[10]);
    // gnssFixOK zählt, nicht nur der Fix-Typ.
    o->fix = p[21] & 1 ? p[20] : 0;
    o->valid = p[11];
    o->satellites = p[23];
    o->lon_e7 = i32(p + 24);
    o->lat_e7 = i32(p + 28);
    o->height_mm = i32(p + 36);
    o->h_acc_mm = u32(p + 40);
    o->v_acc_mm = u32(p + 44);
    o->vel_n_mms = i32(p + 48);
    o->vel_e_mms = i32(p + 52);
    o->vel_d_mms = i32(p + 56);
    o->s_acc_mms = u32(p + 68);
    return true;
}

size_t bsc_ubx_frame(uint8_t *buf, size_t cap, uint8_t cls, uint8_t id, const void *payload, uint16_t len)
{
    if (cap < (size_t)len + 8)
        return 0;
    const uint8_t head[6] = {0xb5, 0x62, cls, id, (uint8_t)len, (uint8_t)(len >> 8)};
    memmove(buf + 6, payload, len);
    memcpy(buf, head, 6);
    uint8_t a = 0, b = 0;
    for (size_t i = 2; i < (size_t)len + 6; i++)
        sum(&a, &b, buf[i]);
    buf[len + 6] = a;
    buf[len + 7] = b;
    return (size_t)len + 8;
}

static size_t key(uint8_t *p, size_t n, uint32_t k, uint32_t v)
{
    // Die Bits 28-30 des Schlüssels nennen die Wertgröße: 1 und 2 = 1 Byte.
    size_t size = (k >> 28 & 7) == 4 ? 4 : (k >> 28 & 7) == 3 ? 2 : 1;
    memcpy(p + n, &k, 4);
    memcpy(p + n + 4, &v, size);
    return n + 4 + size;
}

int bsc_ubx_ack(const bsc_ubx_t *u)
{
    if (u->cls != 0x05 || u->id > 1 || u->len != 2 || u->payload[0] != 0x06 || u->payload[1] != 0x8a)
        return 0;
    return u->id ? 1 : -1;
}

size_t bsc_ubx_signals(uint8_t *buf, size_t cap)
{
    uint8_t p[32] = {0, 1, 0, 0};
    size_t n = 4;
    n = key(p, n, 0x1031001f, 1); // GPS
    n = key(p, n, 0x10310021, 1); // Galileo
    n = key(p, n, 0x10310022, 0); // BeiDou
    n = key(p, n, 0x10310025, 0); // GLONASS
    return bsc_ubx_frame(buf, cap, 0x06, 0x8a, p, (uint16_t)n);
}

size_t bsc_ubx_config(uint8_t *buf, size_t cap, uint32_t baud, uint16_t period_ms)
{
    uint8_t p[64] = {0, 1, 0, 0}; // Version 0, Ebene RAM
    size_t n = 4;
    n = key(p, n, 0x40520001, baud);      // UART1-BAUDRATE
    n = key(p, n, 0x10740002, 0);         // UART1OUTPROT-NMEA aus
    n = key(p, n, 0x20910007, 1);         // NAV-PVT je Messung
    n = key(p, n, 0x30210001, period_ms); // RATE-MEAS
    n = key(p, n, 0x20110021, 4);         // Modell "Automotive": kein Festhalten im Schritt
    return bsc_ubx_frame(buf, cap, 0x06, 0x8a, p, (uint16_t)n);
}
