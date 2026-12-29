// u-blox-Protokoll (UBX), nur was der SAM-M10Q hier braucht.
#pragma once
#include "bsc_format.h"

typedef struct {
    uint8_t state, cls, id, ck_a, ck_b;
    uint16_t len, pos;
    uint8_t payload[100];
    uint32_t bad;
} bsc_ubx_t;

// true, sobald eine vollständige, geprüfte Nachricht in cls/id/payload liegt.
bool bsc_ubx_byte(bsc_ubx_t *u, uint8_t byte);
// NAV-PVT in unseren Eintrag; false bei anderer Nachricht oder Länge.
bool bsc_ubx_pvt(const bsc_ubx_t *u, bsc_gnss_t *out);
// Grundeinstellung als eine VALSET-Nachricht (nur RAM). Gibt die Länge zurück.
size_t bsc_ubx_config(uint8_t *buf, size_t cap, uint32_t baud, uint16_t period_ms);
size_t bsc_ubx_frame(uint8_t *buf, size_t cap, uint8_t cls, uint8_t id, const void *payload, uint16_t len);
int64_t bsc_unix_from_utc(int year, int month, int day, int hour, int min, int sec);
