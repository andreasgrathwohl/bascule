// Ritte im aufgelöteten Flash. Bewusst kein Dateisystem: Ritte liegen am Stück
// in einem Ring, davor ein kleines Verzeichnis. Nach einem Stromausfall findet
// die Suche das Ende des angefangenen Ritts selbst.
#pragma once
#include "bsc_format.h"

#define BSC_SLOTS 128u

typedef struct {
    void *ctx;
    bool (*read)(void *ctx, uint32_t page, uint8_t *buf);
    bool (*write)(void *ctx, uint32_t page, const uint8_t *buf);
    bool (*sync)(void *ctx);
    uint32_t pages;
} bsc_device_t;

enum {
    BSC_SESSION_OPEN = 1,
    BSC_SESSION_TRANSFERRED = 2, // App hat ihn geprüft; darf überschrieben werden
    BSC_SESSION_FREE = 4,        // überschrieben, Eintrag hält nur die Nummer
    BSC_SESSION_RECOVERED = 8,   // Strom weg während der Aufnahme
};

typedef struct __attribute__((packed)) {
    uint32_t magic;
    uint32_t id;
    uint32_t first_page; // im Datenring
    uint32_t page_count;
    uint32_t start_unix;
    uint32_t duration_s;
    uint8_t flags;
    uint8_t sport;
    uint8_t role;
    uint8_t reserved;
    uint32_t crc;
} bsc_session_t;

typedef enum {
    BSC_STORE_OK = 0,
    BSC_STORE_FULL,  // nur noch Ritte, die nicht übertragen sind
    BSC_STORE_IO,
    BSC_STORE_STATE, // falscher Zustand oder unbekannter Ritt
} bsc_store_result_t;

typedef struct {
    bsc_device_t dev;
    bsc_session_t slots[BSC_SLOTS];
    uint32_t ring;     // Seiten im Datenring
    uint32_t head;     // nächste freie Seite
    uint32_t used;     // belegte Seiten
    uint32_t next_id;
    int open;          // Index des laufenden Ritts, -1 = keiner
    uint8_t buf[BSC_PAGE_SIZE];
} bsc_store_t;

bsc_store_result_t bsc_store_mount(bsc_store_t *s, bsc_device_t dev);
// Nummern bis last_used sind vergeben, auch wenn das Verzeichnis sie nicht mehr kennt.
void bsc_store_reserve_ids(bsc_store_t *s, uint32_t last_used);
bsc_store_result_t bsc_store_begin(bsc_store_t *s, uint32_t start_unix, uint8_t role, uint8_t sport, uint32_t *id);
// Versiegelt die Seite (Ritt, Nummer, CRC) im übergebenen Puffer und schreibt sie.
bsc_store_result_t bsc_store_append(bsc_store_t *s, uint8_t *page);
bsc_store_result_t bsc_store_end(bsc_store_t *s, uint32_t duration_s, uint32_t start_unix);
bsc_store_result_t bsc_store_read(bsc_store_t *s, uint32_t id, uint32_t seq, uint8_t *page);
bsc_store_result_t bsc_store_mark_transferred(bsc_store_t *s, uint32_t id);
bsc_store_result_t bsc_store_set_sport(bsc_store_t *s, uint32_t id, uint8_t sport);
const bsc_session_t *bsc_store_find(const bsc_store_t *s, uint32_t id);
// Älteste zuerst; after_id = 0 beginnt vorn. NULL = Ende.
const bsc_session_t *bsc_store_next(const bsc_store_t *s, uint32_t after_id);
// Seiten, die ohne Verlust ungelesener Ritte noch beschreibbar sind.
uint32_t bsc_store_writable(const bsc_store_t *s);
