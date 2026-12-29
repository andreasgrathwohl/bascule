// Prüft den Kern am PC:  make -C firmware/test
#include "bsc_charge.h"
#include "bsc_imu_stream.h"
#include "bsc_ride_state.h"
#include "bsc_store.h"
#include "bsc_ubx.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int checks;
#define CHECK(x) do { checks++; if (!(x)) { printf("FEHLER %s:%d  %s\n", __FILE__, __LINE__, #x); exit(1); } } while (0)

// ---- Flash-Attrappe, die nach n Schreibvorgängen den Strom verliert ----
// Unlesbare Seiten (bad) heilt ein neuer Schreibvorgang wie beim echten Speicher.
typedef struct { uint8_t *mem; uint32_t pages; long budget; bool bad[1200]; } fake_t;
static bool f_read(void *c, uint32_t p, uint8_t *b) { fake_t *f = c; if (p >= f->pages || f->bad[p]) return false; memcpy(b, f->mem + p * BSC_PAGE_SIZE, BSC_PAGE_SIZE); return true; }
static bool f_write(void *c, uint32_t p, const uint8_t *b) { fake_t *f = c; if (p >= f->pages || f->budget == 0) return false; if (f->budget > 0) f->budget--; f->bad[p] = false; memcpy(f->mem + p * BSC_PAGE_SIZE, b, BSC_PAGE_SIZE); return true; }
static bool f_sync(void *c) { (void)c; return true; }
static fake_t fake(uint32_t data_pages) { fake_t f = {.pages = data_pages + BSC_SLOTS, .budget = -1}; f.mem = malloc((size_t)f.pages * BSC_PAGE_SIZE); memset(f.mem, 0xff, (size_t)f.pages * BSC_PAGE_SIZE); return f; }
static bsc_device_t dev(fake_t *f) { return (bsc_device_t){f, f_read, f_write, f_sync, f->pages}; }
static void fill(uint8_t *page, uint32_t v) { bsc_page_header_t h = {.magic = BSC_PAGE_MAGIC, .version = 1, .used = 100}; memset(page, 0, BSC_PAGE_SIZE); memcpy(page, &h, sizeof h); memcpy(page + BSC_HEADER_SIZE, &v, 4); }
static uint32_t value(const uint8_t *page) { uint32_t v; memcpy(&v, page + BSC_HEADER_SIZE, 4); return v; }
static bsc_store_result_t ride(bsc_store_t *s, uint32_t n, uint32_t *id) {
    static uint8_t p[BSC_PAGE_SIZE]; bsc_store_result_t r = bsc_store_begin(s, 1000, 0, 0, id); if (r) return r;
    for (uint32_t i = 0; i < n; i++) { fill(p, *id * 1000 + i); if ((r = bsc_store_append(s, p))) return r; }
    return bsc_store_end(s, n, 0);
}
static bool intact(bsc_store_t *s, uint32_t id, uint32_t n) {
    static uint8_t p[BSC_PAGE_SIZE]; const bsc_session_t *e = bsc_store_find(s, id); if (!e || e->page_count != n) return false;
    for (uint32_t i = 0; i < n; i++) if (bsc_store_read(s, id, i, p) || value(p) != id * 1000 + i) return false;
    return true;
}

static void test_store(void) {
    static bsc_store_t s; fake_t f = fake(50); uint32_t a, b, c;
    CHECK(!bsc_store_mount(&s, dev(&f))); CHECK(!bsc_store_next(&s, 0));
    CHECK(!ride(&s, 20, &a)); CHECK(!ride(&s, 20, &b)); CHECK(b == a + 1);
    CHECK(bsc_store_writable(&s) == 10);
    // Voll: der ungelesene Ritt darf nie überschrieben werden.
    CHECK(ride(&s, 20, &c) == BSC_STORE_FULL); CHECK(!bsc_store_end(&s, 0, 0));
    CHECK(intact(&s, a, 20) && intact(&s, b, 20) && intact(&s, c, 10));
    // Nach Bestätigung geht es weiter, über das Ringende hinweg.
    CHECK(!bsc_store_mark_transferred(&s, a)); CHECK(bsc_store_writable(&s) == 20);
    uint32_t d; CHECK(!ride(&s, 18, &d)); CHECK(!bsc_store_find(&s, a));
    CHECK(intact(&s, b, 20) && intact(&s, c, 10) && intact(&s, d, 18));
    CHECK(!bsc_store_mount(&s, dev(&f)));
    CHECK(intact(&s, b, 20) && intact(&s, c, 10) && intact(&s, d, 18));
    CHECK(bsc_store_next(&s, 0)->id == b && bsc_store_next(&s, b)->id == c && !bsc_store_next(&s, d));
    CHECK(!bsc_store_set_sport(&s, d, BSC_SPORT_DRESSAGE)); CHECK(!bsc_store_mount(&s, dev(&f)));
    CHECK(bsc_store_find(&s, d)->sport == BSC_SPORT_DRESSAGE);
    CHECK(bsc_store_set_sport(&s, d, 99) == BSC_STORE_STATE);
    // Nummern beginnen auch nach dem Freigeben nicht von vorn.
    CHECK(!bsc_store_mark_transferred(&s, b) && !bsc_store_mark_transferred(&s, c) && !bsc_store_mark_transferred(&s, d));
    uint32_t e; CHECK(!ride(&s, 50, &e)); CHECK(!bsc_store_mount(&s, dev(&f))); CHECK(intact(&s, e, 50) && e == d + 1);
    // Kaputte Seite wird gemeldet, nicht ausgeliefert.
    f.mem[(BSC_SLOTS + s.slots[e % BSC_SLOTS].first_page) * BSC_PAGE_SIZE + 60] ^= 1; uint8_t p[BSC_PAGE_SIZE];
    CHECK(bsc_store_read(&s, e, 0, p) == BSC_STORE_IO);
    free(f.mem);
    // Mehr Ritte als Verzeichnisplätze.
    f = fake(1000); CHECK(!bsc_store_mount(&s, dev(&f)));
    for (int i = 0; i < 400; i++) { CHECK(!ride(&s, 3, &a)); CHECK(!bsc_store_mark_transferred(&s, a)); }
    CHECK(!bsc_store_mount(&s, dev(&f))); CHECK(intact(&s, a, 3) && a == 400);
    free(f.mem);
}

static void test_power_loss(void) {
    // Drei Ritte, Strom weg nach jedem einzelnen Schreibvorgang.
    static bsc_store_t s; uint8_t p[BSC_PAGE_SIZE];
    for (long cut = 0; cut < 90; cut++) {
        fake_t f = fake(40); uint32_t id = 0, done[4] = {0}; int n = 0; CHECK(!bsc_store_mount(&s, dev(&f)));
        f.budget = cut;
        for (int k = 0; k < 4; k++) { if (ride(&s, 15, &id)) break; done[n++] = id; if (bsc_store_mark_transferred(&s, id)) break; }
        f.budget = -1;
        CHECK(!bsc_store_mount(&s, dev(&f)));
        if (n) CHECK(intact(&s, done[n - 1], 15));
        // Der angebrochene Ritt ist bis zur letzten geschriebenen Seite lesbar.
        for (const bsc_session_t *e = bsc_store_next(&s, 0); e; e = bsc_store_next(&s, e->id)) {
            CHECK(!(e->flags & BSC_SESSION_OPEN));
            for (uint32_t i = 0; i < e->page_count; i++) CHECK(!bsc_store_read(&s, e->id, i, p) && value(p) == e->id * 1000 + i);
        }
        if (cut == 10) CHECK(bsc_store_next(&s, 0)->page_count == 9);
        uint32_t next; bsc_store_result_t r = ride(&s, 5, &next); CHECK(r == BSC_STORE_OK || r == BSC_STORE_FULL);
        if (!r) CHECK(intact(&s, next, 5) && next > id);
        free(f.mem);
    }
}

static uint32_t start_ride(bsc_store_t *s, uint32_t n) { // Akku leer mitten im Ritt
    static uint8_t p[BSC_PAGE_SIZE]; uint32_t id; CHECK(!bsc_store_begin(s, 1000, 0, BSC_SPORT_DRESSAGE, &id));
    for (uint32_t i = 0; i < n; i++) { fill(p, id * 1000 + i); CHECK(!bsc_store_append(s, p)); }
    return id;
}

static void test_bad_pages(void) {
    static bsc_store_t s; static uint8_t p[BSC_PAGE_SIZE]; uint32_t a, b, c;
    // Abgebrochener Ritt, irgendwo darin eine unlesbare Seite: nur diese eine fehlt.
    for (uint32_t bad = 0; bad < 600; bad += 7) {
        fake_t f = fake(1000); CHECK(!bsc_store_mount(&s, dev(&f))); a = start_ride(&s, 600);
        f.bad[BSC_SLOTS + bad] = true; CHECK(!bsc_store_mount(&s, dev(&f)));
        CHECK(bsc_store_find(&s, a)->page_count == 600);
        for (uint32_t i = 0; i < 600; i++) CHECK(bsc_store_read(&s, a, i, p) == (i == bad ? BSC_STORE_IO : BSC_STORE_OK));
        free(f.mem);
    }
    // Ein ganzer Löschblock weg, mitten drin und am Ende.
    fake_t f = fake(1000); CHECK(!bsc_store_mount(&s, dev(&f))); a = start_ride(&s, 600);
    for (int i = 280; i < 344; i++) f.bad[BSC_SLOTS + i] = true;
    CHECK(!bsc_store_mount(&s, dev(&f))); CHECK(bsc_store_find(&s, a)->page_count == 600); free(f.mem);
    f = fake(1000); CHECK(!bsc_store_mount(&s, dev(&f))); a = start_ride(&s, 600);
    f.bad[BSC_SLOTS + 599] = true; CHECK(!bsc_store_mount(&s, dev(&f))); CHECK(bsc_store_find(&s, a)->page_count == 599);
    CHECK(!ride(&s, 5, &b)); CHECK(intact(&s, b, 5)); free(f.mem);

    // Jeder Verzeichniseintrag kann ausfallen, auch ein leerer: Kein Ritt geht verloren.
    for (uint32_t bad = 0; bad < BSC_SLOTS; bad++) {
        f = fake(200); CHECK(!bsc_store_mount(&s, dev(&f)));
        CHECK(!ride(&s, 20, &a) && !ride(&s, 30, &b) && !ride(&s, 40, &c));
        f.bad[bad] = true; CHECK(!bsc_store_mount(&s, dev(&f)));
        CHECK(intact(&s, a, 20) && intact(&s, b, 30) && intact(&s, c, 40)); CHECK(bsc_store_writable(&s) == 110);
        CHECK(!bsc_store_mount(&s, dev(&f))); // geheilt und bleibt so
        CHECK(!f.bad[bad]); CHECK(intact(&s, a, 20) && intact(&s, b, 30) && intact(&s, c, 40));
        uint32_t d; CHECK(!ride(&s, 50, &d)); CHECK(d > c && intact(&s, d, 50) && intact(&s, a, 20) && intact(&s, c, 40));
        free(f.mem);
    }
    // Eintrag weg und seine erste Seite auch: Der Platz bleibt belegt, fremde Seiten werden nie ausgeliefert.
    f = fake(200); CHECK(!bsc_store_mount(&s, dev(&f))); CHECK(!ride(&s, 20, &a) && !ride(&s, 30, &b) && !ride(&s, 40, &c));
    f.bad[b % BSC_SLOTS] = f.bad[BSC_SLOTS + 20] = true; CHECK(!bsc_store_mount(&s, dev(&f)));
    CHECK(intact(&s, a, 20) && !bsc_store_find(&s, b) && intact(&s, c, 40)); CHECK(bsc_store_writable(&s) == 110);
    free(f.mem);
    // Nummern aus dem Festspeicher gelten weiter, wenn das Verzeichnis sie verloren hat.
    f = fake(50); CHECK(!bsc_store_mount(&s, dev(&f))); bsc_store_reserve_ids(&s, 41); CHECK(!ride(&s, 5, &a)); CHECK(a == 42);
    bsc_store_reserve_ids(&s, 10); CHECK(!ride(&s, 5, &a)); CHECK(a == 43); free(f.mem);
}

// ---- Bewegungssensor ----
static uint32_t got[200000], got_n, lost_n, lost_at; static int16_t last_acc;
static void on_sample(void *c, uint32_t i, const bsc_imu_sample_t *s, const int16_t *h) { (void)c; (void)h; got[got_n++] = i; last_acc = s->acc[0]; CHECK((uint16_t)s->acc[0] == (uint16_t)i); }
static void on_lost(void *c, uint32_t i, uint32_t n) { (void)c; if (!lost_n) lost_at = i; lost_n += n; }
static void slot(bsc_fifo_t *f, uint32_t i, double tps) {
    int16_t v[3] = {(int16_t)i, 0, 0}; uint8_t d[6]; memcpy(d, v, 6);
    if (i % 8 == 0) { uint32_t t = (uint32_t)(0xfffff000u + (uint64_t)(i * tps)); uint8_t td[6] = {0}; memcpy(td, &t, 4); bsc_fifo_word(f, 4, i & 3, td); }
    bsc_fifo_word(f, 1, i & 3, d); bsc_fifo_word(f, 2, i & 3, d); bsc_fifo_word(f, 0x1d, i & 3, d);
}
static void test_fifo(void) {
    static bsc_fifo_t f = {.sample = on_sample, .lost = on_lost}; double tps = 96.0; // Zeittakt läuft dabei über
    bsc_fifo_init(&f, 96.0f); got_n = lost_n = 0;
    for (uint32_t i = 0; i < 60000; i++) slot(&f, i, tps);
    bsc_fifo_flush(&f); CHECK(got_n == 60000 && lost_n == 0);
    // Lücken aller Längen, auch Vielfache von 4 (der Zähler im FIFO sieht sie nicht).
    for (uint32_t gap = 1; gap < 600; gap += 7) for (uint32_t phase = 0; phase < 8; phase++) {
        bsc_fifo_init(&f, 96.0f); f.sample = NULL; got_n = lost_n = 0;
        extern void on_count(void *, uint32_t, const bsc_imu_sample_t *, const int16_t *); f.sample = on_count;
        for (uint32_t i = 0; i < 100; i++) slot(&f, i, tps);
        for (uint32_t i = 100 + phase + gap; i < 1000; i++) slot(&f, i, tps);
        bsc_fifo_flush(&f); CHECK(lost_n == gap + phase); CHECK(f.next_index == 1000);
    }
}
void on_count(void *c, uint32_t i, const bsc_imu_sample_t *s, const int16_t *h) { (void)c; (void)h; got_n++; /* nach der nächsten Zeitmarke stimmt die Nummer wieder */ if (i > 800) CHECK((uint16_t)s->acc[0] == (uint16_t)i); }

static void on_any(void *c, uint32_t i, const bsc_imu_sample_t *s, const int16_t *h) { (void)c; (void)i; (void)s; (void)h; }
static void test_restart(void) {
    static bsc_fifo_t f; bsc_fifo_init(&f, 96.0f); f.sample = on_any; f.lost = on_lost; got_n = lost_n = 0;
    for (uint32_t i = 0; i < 1003; i++) slot(&f, i, 96);
    bsc_fifo_restart(&f, 500); // die angefangene Probe zählt nicht
    CHECK(f.next_index == 1502 && lost_n == 500);
    // Danach beginnt der Zeittakt des Sensors bei null; daraus darf keine Lücke werden.
    for (uint32_t i = 0; i < 200; i++) { uint8_t d[6] = {0}; if (i % 8 == 0) { uint32_t t = i * 96; uint8_t td[6] = {0}; memcpy(td, &t, 4); bsc_fifo_word(&f, 4, i & 3, td); } bsc_fifo_word(&f, 1, i & 3, d); bsc_fifo_word(&f, 2, i & 3, d); }
    bsc_fifo_flush(&f); CHECK(f.next_index == 1702 && lost_n == 500);
}

static void test_charge(void) {
    bsc_charge_t c = {0};
    for (int i = 0; i < 100; i++) CHECK(!bsc_charge_tick(&c, true, 380)); // 25 °C
    CHECK(!bsc_charge_tick(&c, true, 190)); CHECK(!bsc_charge_tick(&c, true, 380)); // ein Ausreißer sperrt nicht
    CHECK(!bsc_charge_tick(&c, true, 190)); CHECK(!bsc_charge_tick(&c, true, 190)); CHECK(bsc_charge_tick(&c, true, 190));
    for (int i = 0; i < 100; i++) CHECK(bsc_charge_tick(&c, true, 210)); // zwischen 40 und 43 °C bleibt es dabei
    CHECK(!bsc_charge_tick(&c, true, 225));
    for (int i = 0; i < 3; i++) bsc_charge_tick(&c, true, 190);
    for (int i = 0; i < 59; i++) CHECK(bsc_charge_tick(&c, true, 300)); // frühestens nach einer Minute
    CHECK(!bsc_charge_tick(&c, true, 300));
    // Defekte Messung: nie Anlass zum Sperren und nie eine Dauersperre.
    for (int i = 0; i < 100; i++) CHECK(!bsc_charge_tick(&c, true, i % 2 ? -1 : 20));
    for (int i = 0; i < 3; i++) bsc_charge_tick(&c, true, 190);
    for (int i = 0; i < 59; i++) CHECK(bsc_charge_tick(&c, true, -1));
    CHECK(!bsc_charge_tick(&c, true, -1));
    for (int i = 0; i < 3; i++) bsc_charge_tick(&c, true, 190);
    CHECK(!bsc_charge_tick(&c, false, 190)); // ohne USB gibt es nichts zu sperren
}

typedef struct { uint8_t pages[400][BSC_PAGE_SIZE]; uint32_t n; } sink_t;
static bool to_sink(void *c, const uint8_t *p) { sink_t *s = c; if (s->n == 400) return false; memcpy(s->pages[s->n++], p, BSC_PAGE_SIZE); return true; }
static void test_packer(void) {
    static sink_t k; static bsc_writer_t w; static bsc_packer_t p; k.n = 0; bsc_writer_init(&w, to_sink, &k); bsc_packer_init(&p, &w);
    for (uint32_t i = 0; i < 5000; i++) { // Stoß bei 1000 (Dauer 5) und 1020 (überlappend) und ganz am Anfang
        bool hit = i == 3 || (i >= 1000 && i < 1005) || i == 1020; bsc_imu_sample_t s = {.acc = {hit ? 32767 : (int16_t)i, 1, 2}, .gyro = {3, 4, 5}}; int16_t h[3] = {(int16_t)i, 7, 8}; bsc_packer_sample(&p, i, &s, h, i); }
    bsc_packer_flush(&p, 5000); bsc_writer_flush(&w, 5000);
    uint32_t next = 0; bool hg[5000] = {0};
    for (uint32_t n = 0; n < k.n; n++) { bsc_page_header_t ph; memcpy(&ph, k.pages[n], sizeof ph); const uint8_t *q = k.pages[n] + BSC_HEADER_SIZE, *end = q + ph.used;
        while (q < end) { bsc_rec_header_t r; bsc_block_t b; memcpy(&r, q, 4); memcpy(&b, q + 4, 8); const uint8_t *d = q + 12; CHECK(r.len == 8 + b.count * (r.type == BSC_REC_IMU ? 12 : 6));
            for (uint32_t i = 0; i < b.count; i++) if (r.type == BSC_REC_IMU) { CHECK(b.first_index + i == next); next++; } else { int16_t v; memcpy(&v, d + i * 6, 2); CHECK((uint32_t)v == b.first_index + i); CHECK(!hg[v]); hg[v] = true; }
            q += 4 + r.len; } CHECK(q == end); }
    CHECK(next == 5000);
    for (uint32_t i = 0; i < 5000; i++) CHECK(hg[i] == (i <= 3 + 24 || (i >= 976 && i <= 1044)));
}

static void test_ubx(void) {
    bsc_ubx_t u = {0}; uint8_t pvt[92] = {0}, buf[128]; uint16_t year = 2026; memcpy(pvt + 4, &year, 2); pvt[6] = 12; pvt[7] = 29; pvt[8] = 8; pvt[9] = 30; pvt[11] = 7; pvt[20] = 3; pvt[21] = 1; pvt[23] = 17;
    int32_t lon = -91234567; memcpy(pvt + 24, &lon, 4); size_t n = bsc_ubx_frame(buf, sizeof buf, 1, 7, pvt, 92); CHECK(n == 100);
    bsc_gnss_t g; int hits = 0; const uint8_t junk[] = {0xb5, 0xb5, 0x62, 1, 7, 0xff, 0xff, 0xb5};
    for (size_t i = 0; i < sizeof junk; i++) CHECK(!bsc_ubx_byte(&u, junk[i]));
    for (size_t i = 0; i < n; i++) if (bsc_ubx_byte(&u, buf[i])) { hits++; CHECK(bsc_ubx_pvt(&u, &g)); }
    CHECK(hits == 1 && g.lon_e7 == lon && g.fix == 3 && g.satellites == 17 && g.unix_s == 1798533000u);
    buf[50] ^= 4; for (size_t i = 0; i < n; i++) CHECK(!bsc_ubx_byte(&u, buf[i]));
    CHECK(u.bad == 1);
    // Bekanntes Beispiel aus dem Protokoll: Abfrage von MON-VER.
    const uint8_t ver[8] = {0xb5, 0x62, 0x0a, 0x04, 0, 0, 0x0e, 0x34}; CHECK(bsc_ubx_frame(buf, sizeof buf, 0x0a, 4, "", 0) == 8 && !memcmp(buf, ver, 8));
    n = bsc_ubx_config(buf, sizeof buf, 115200, 100); CHECK(n == 8 + 4 + 8 + 5 + 5 + 6 + 5);
    CHECK(bsc_ubx_signals(buf, sizeof buf) == 8 + 4 + 4 * 5);
    uint8_t set[2] = {0x06, 0x8a}; int ack = 9; bsc_ubx_t v = {0};
    for (int ok = 0; ok < 2; ok++) { n = bsc_ubx_frame(buf, sizeof buf, 5, (uint8_t)ok, set, 2); for (size_t i = 0; i < n; i++) if (bsc_ubx_byte(&v, buf[i])) ack = bsc_ubx_ack(&v); CHECK(ack == (ok ? 1 : -1)); }
    set[1] = 0x01; n = bsc_ubx_frame(buf, sizeof buf, 5, 1, set, 2); for (size_t i = 0; i < n; i++) if (bsc_ubx_byte(&v, buf[i])) ack = bsc_ubx_ack(&v); CHECK(ack == 0);
    CHECK(bsc_unix_from_utc(2000, 2, 29, 0, 0, 0) == 951782400);
    CHECK(bsc_crc32(0, "123456789", 9) == 0xcbf43926u);
}

static bsc_state_t run(bsc_ride_state_t *s, bsc_inputs_t in, int secs) { bsc_state_t st = s->state; while (secs--) st = bsc_ride_state_tick(s, &in); return st; }
static void test_state(void) {
    bsc_ride_state_t s; bsc_ride_state_init(&s, false); bsc_inputs_t still = {0}, move = {.moving = true}, app = {.app_connected = true}, usb = {.usb = true};
    CHECK(run(&s, move, 13) == BSC_READY); CHECK(run(&s, move, 1) == BSC_RECORDING);
    CHECK(run(&s, still, 299) == BSC_RECORDING); // lange Pause im Halten bleibt ein Ritt
    CHECK(run(&s, move, 1) == BSC_RECORDING); CHECK(run(&s, still, 300) == BSC_READY); CHECK(s.stop_reason == BSC_STOP_STILL);
    CHECK(run(&s, app, 1000) == BSC_READY); CHECK(run(&s, still, 1) == BSC_SLEEP);
    CHECK(run(&s, move, 1) == BSC_SLEEP); CHECK(run(&s, app, 1) == BSC_READY); // nur ein Handy hält noch auf
    bsc_inputs_t go = {.cmd_start = true}, halt = {.cmd_stop = true, .moving = true}; CHECK(run(&s, go, 1) == BSC_RECORDING); CHECK(run(&s, halt, 1) == BSC_READY);
    CHECK(run(&s, move, 100) == BSC_READY); CHECK(run(&s, still, 60) == BSC_READY); CHECK(run(&s, move, 20) == BSC_RECORDING);
    CHECK(run(&s, usb, 1) == BSC_DOCKED); CHECK(run(&s, still, 1) == BSC_READY); // Ausstecken weckt
    bsc_inputs_t full = {.moving = true, .storage_full = true}, low = {.moving = true, .battery_low = true}; CHECK(run(&s, full, 100) == BSC_READY); CHECK(run(&s, low, 5) == BSC_SLEEP);
    // Falscher Alarm in Putzkiste oder Anhänger: nach 15 Sekunden wieder schlafen.
    bsc_ride_state_init(&s, true); CHECK(run(&s, move, 2) == BSC_CHECKING); CHECK(run(&s, still, 12) == BSC_CHECKING); CHECK(run(&s, still, 1) == BSC_SLEEP);
    // Echter Ritt: Er beginnt durch die Prüfung keine Sekunde später.
    bsc_ride_state_init(&s, true); CHECK(run(&s, move, 4) == BSC_CHECKING); CHECK(run(&s, move, 9) == BSC_READY); CHECK(run(&s, move, 1) == BSC_RECORDING);
    bsc_ride_state_init(&s, true); CHECK(run(&s, usb, 1) == BSC_DOCKED); bsc_ride_state_init(&s, true); CHECK(run(&s, low, 1) == BSC_SLEEP);
    bsc_activity_t a = {0}; int16_t v[3] = {0, 0, 2049}; for (int i = 0; i < 480; i++) bsc_activity_add(&a, v, 0.000488f); CHECK(!bsc_activity_moving(&a));
    for (int i = 0; i < 480; i++) { v[2] = (int16_t)(2049 + (i / 120 % 2 ? 200 : -200)); bsc_activity_add(&a, v, 0.000488f); } CHECK(bsc_activity_moving(&a));
}

int main(void) {
    test_ubx(); test_fifo(); test_restart(); test_charge(); test_packer(); test_store(); test_power_loss(); test_bad_pages(); test_state();
    printf("ok, %d Prüfungen\n", checks); return 0;
}
