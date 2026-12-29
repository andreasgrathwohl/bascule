// Prüft unsere Änderung an Dhara (map.c, raw_gc): Eine unlesbare Datenseite darf das
// Aufräumen und damit jede weitere Aufnahme nicht für immer blockieren.
#include "map.h"
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int checks;
#define CHECK(x) do { checks++; if (!(x)) { printf("FEHLER %s:%d  %s\n", __FILE__, __LINE__, #x); exit(1); } } while (0)

// Kleiner Speicher mit den Regeln eines NAND: nur gelöschte Seiten beschreiben, der Reihe
// nach, und eine Seite, deren Prüfsumme nicht mehr aufgeht (bad), bis der Block gelöscht wird.
enum { PAGE = 2048, PPB = 64, BLOCKS = 24, PAGES = BLOCKS * PPB };
static uint8_t mem[PAGES][PAGE], work[PAGE];
static bool used[PAGES], bad[PAGES];
static int highest[BLOCKS], failed_copies;
static const struct dhara_nand nand = {.log2_page_size = 11, .log2_ppb = 6, .num_blocks = BLOCKS};

int dhara_nand_is_bad(const struct dhara_nand *n, dhara_block_t b) { (void)n; (void)b; return 0; }
void dhara_nand_mark_bad(const struct dhara_nand *n, dhara_block_t b) { (void)n; (void)b; CHECK(!"kein Block darf ausfallen"); }
int dhara_nand_erase(const struct dhara_nand *n, dhara_block_t b, dhara_error_t *e) { (void)n; (void)e; memset(mem[b * PPB], 0xff, PPB * PAGE); memset(&used[b * PPB], 0, PPB); memset(&bad[b * PPB], 0, PPB); highest[b] = -1; return 0; }
static void program(dhara_page_t p, const uint8_t *d) { CHECK(!used[p] && (int)(p % PPB) > highest[p / PPB]); highest[p / PPB] = p % PPB; used[p] = true; memmove(mem[p], d, PAGE); }
int dhara_nand_prog(const struct dhara_nand *n, dhara_page_t p, const uint8_t *d, dhara_error_t *e) { (void)n; (void)e; program(p, d); return 0; }
int dhara_nand_is_free(const struct dhara_nand *n, dhara_page_t p) { (void)n; return !used[p]; }
int dhara_nand_read(const struct dhara_nand *n, dhara_page_t p, size_t o, size_t l, uint8_t *d, dhara_error_t *e) { (void)n; if (bad[p]) { dhara_set_error(e, DHARA_E_ECC); return -1; } memcpy(d, mem[p] + o, l); return 0; }
int dhara_nand_copy(const struct dhara_nand *n, dhara_page_t s, dhara_page_t t, dhara_error_t *e) { (void)n; if (bad[s]) { failed_copies++; dhara_set_error(e, DHARA_E_ECC); return -1; } program(t, mem[s]); return 0; }

static uint32_t version[PAGES];
static void content(uint8_t *d, uint32_t sector, uint32_t v) { for (uint32_t i = 0; i < PAGE / 4; i++) ((uint32_t *)d)[i] = sector * 2654435761u + v * 40503u + i; }
static bool blank(const uint8_t *d) { for (int i = 0; i < PAGE; i++) if (d[i] != 0xff) return false; return true; }

static void scenario(uint32_t victim, bool restart) {
    static struct dhara_map m; static uint8_t a[PAGE] __attribute__((aligned(4))), b[PAGE] __attribute__((aligned(4))); dhara_error_t e = DHARA_E_NONE; dhara_page_t p;
    for (int i = 0; i < BLOCKS; i++) dhara_nand_erase(&nand, i, NULL);
    failed_copies = 0; dhara_map_init(&m, &nand, work, 4); dhara_map_resume(&m, &e);
    const uint32_t n = dhara_map_capacity(&m) * 3 / 4;
    CHECK(n > 300 && victim < n);
    for (uint32_t s = 0; s < n; s++) { version[s] = 0; content(a, s, 0); CHECK(!dhara_map_write(&m, s, a, &e)); }
    CHECK(!dhara_map_sync(&m, &e)); CHECK(!dhara_map_find(&m, victim, &p, &e)); bad[p] = true;
    // Der Ring läuft mehrmals ganz herum, das Aufräumen kommt sicher an der Seite vorbei.
    for (uint32_t i = 1; i < 5 * PAGES; i++) {
        const uint32_t s = i * 7 % n; if (s == victim) continue;
        content(a, s, i); if (dhara_map_write(&m, s, a, &e)) { printf("Schreiben %u scheitert für immer: %s\n", i, dhara_strerror(e)); exit(1); } version[s] = i;
        if (restart && i % 97 == 0) { CHECK(!dhara_map_sync(&m, &e)); dhara_map_init(&m, &nand, work, 4); CHECK(!dhara_map_resume(&m, &e)); CHECK(dhara_map_size(&m) == n); }
    }
    CHECK(failed_copies == 1); // danach ist sie ersetzt
    for (uint32_t s = 0; s < n; s++) { CHECK(!dhara_map_read(&m, s, b, &e)); content(a, s, version[s]); CHECK(s == victim ? blank(b) : !memcmp(a, b, PAGE)); }
    content(a, victim, 9); CHECK(!dhara_map_write(&m, victim, a, &e)); CHECK(!dhara_map_read(&m, victim, b, &e)); CHECK(!memcmp(a, b, PAGE));
}

int main(void) {
    for (uint32_t v = 0; v < 300; v += 13) { scenario(v, false); scenario(v, true); }
    printf("ok, Dhara: %d Prüfungen\n", checks); return 0;
}
