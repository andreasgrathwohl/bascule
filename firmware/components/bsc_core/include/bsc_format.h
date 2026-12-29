// Aufzeichnungsformat. Beschreibung: docs/FORMAT.md. Reines C ohne ESP-IDF,
// damit dieselben Dateien am PC getestet werden. Alle Zahlen little-endian.
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define BSC_PAGE_SIZE 2048u
#define BSC_HEADER_SIZE 32u
#define BSC_PAYLOAD_SIZE (BSC_PAGE_SIZE - BSC_HEADER_SIZE)
#define BSC_PAGE_MAGIC 0x50435342u // "BSCP"
#define BSC_FORMAT_VERSION 1u

// Wo der Sensor sitzt. Dieselbe Platine kann am Gurt oder an den
// Hinterbeinen sitzen; die Auswertung muss das wissen.
typedef enum {
    BSC_ROLE_GIRTH = 0,
    BSC_ROLE_HIND_LEFT = 1,
    BSC_ROLE_HIND_RIGHT = 2,
    BSC_ROLE_CROUP = 3,
    BSC_ROLE_FORE_LEFT = 4,
    BSC_ROLE_FORE_RIGHT = 5,
    BSC_ROLE_COUNT
} bsc_role_t;

// Nur ein Etikett für die App. Aufgezeichnet wird immer gleich, deshalb lässt
// sich die Sportart auch nach dem Ritt noch ändern.
typedef enum {
    BSC_SPORT_UNKNOWN = 0,
    BSC_SPORT_DRESSAGE = 1,
    BSC_SPORT_JUMPING = 2,
    BSC_SPORT_CROSS_COUNTRY = 3,
    BSC_SPORT_COUNT
} bsc_sport_t;

typedef enum {
    BSC_REC_META = 1,
    BSC_REC_IMU = 2,
    BSC_REC_HIGH_G = 3,
    BSC_REC_CLOCK = 4,
    BSC_REC_GNSS = 5,
    BSC_REC_POWER = 6,
    BSC_REC_EVENT = 7,
    BSC_REC_PHONE_TIME = 8,
} bsc_rec_type_t;

typedef enum {
    BSC_EV_SAMPLES_LOST = 1,  // value = Anzahl, index = erste fehlende Probe
    BSC_EV_FIFO_OVERRUN = 2,
    BSC_EV_PAGES_DROPPED = 3, // value = Seiten, die der Speicher nicht annahm
    BSC_EV_STOP = 4,          // value = bsc_stop_reason_t
    BSC_EV_MARKER = 5,        // Markierung aus der App
    BSC_EV_SENSOR_RESTART = 6, // Bewegungssensor hatte seine Einstellung verloren
} bsc_event_t;

typedef struct __attribute__((packed)) {
    uint32_t magic;
    uint8_t version;
    uint8_t flags;
    uint16_t used;       // belegte Nutzbytes
    uint32_t session_id;
    uint32_t seq;        // 0, 1, 2 ... lückenlos je Ritt
    uint64_t t_us;       // Gerätezeit beim Schließen der Seite
    uint32_t reserved;
    uint32_t crc;        // CRC-32 über Kopf (crc = 0) und belegte Nutzbytes
} bsc_page_header_t;

typedef struct __attribute__((packed)) {
    uint8_t type;
    uint8_t flags;
    uint16_t len; // ohne diesen Kopf
} bsc_rec_header_t;

typedef struct __attribute__((packed)) {
    uint8_t role;
    uint8_t sport;
    uint16_t odr_hz;
    float acc_g_per_lsb;
    float gyro_dps_per_lsb;
    float high_g_per_lsb;
    float tick_us; // nominelle Dauer eines Sensor-Zeittakts
    uint8_t device_id[6];
    char firmware[18];
} bsc_meta_t;

typedef struct {
    int16_t acc[3];
    int16_t gyro[3];
} bsc_imu_sample_t;

typedef struct __attribute__((packed)) {
    uint32_t first_index;
    uint16_t count;
    uint16_t reserved;
} bsc_block_t; // gefolgt von count Proben (IMU: 12 Byte, HIGH_G: 6 Byte)

// Verbindet drei Uhren: Probennummer, Sensortakt, Gerätezeit.
typedef struct __attribute__((packed)) {
    uint32_t index;
    uint32_t index_ticks;
    uint32_t now_ticks;
    uint32_t reserved;
    uint64_t now_us;
} bsc_clock_t;

typedef struct __attribute__((packed)) {
    uint64_t rx_us;  // Gerätezeit beim Empfang
    uint64_t pps_us; // Gerätezeit des letzten Sekundenpulses, 0 = keiner
    uint32_t itow_ms;
    uint32_t unix_s; // 0 = Zeit noch ungültig
    int32_t lon_e7, lat_e7;
    int32_t height_mm;
    uint32_t h_acc_mm, v_acc_mm;
    int32_t vel_n_mms, vel_e_mms, vel_d_mms;
    uint32_t s_acc_mms;
    uint8_t fix, satellites, valid, reserved;
} bsc_gnss_t;

typedef struct __attribute__((packed)) {
    uint64_t t_us;
    uint16_t battery_mv;
    int16_t temperature_c10;
} bsc_power_t;

typedef struct __attribute__((packed)) {
    uint64_t t_us;
    uint16_t code;
    uint16_t reserved;
    uint32_t value;
    uint32_t index;
} bsc_event_rec_t;

// Zeit des Handys, um mehrere Sensoren auch in der Halle abzugleichen.
typedef struct __attribute__((packed)) {
    uint64_t t_us;
    uint64_t unix_ms;
} bsc_phone_time_t;

uint32_t bsc_crc32(uint32_t crc, const void *data, size_t len);

typedef struct {
    uint8_t page[BSC_PAGE_SIZE];
    uint16_t used;
    // Übernimmt eine volle Seite. Sitzung, Nummer und CRC setzt erst der
    // Speicher, damit verworfene Seiten keine Lücke in der Zählung reißen.
    bool (*emit)(void *ctx, const uint8_t *page);
    void *ctx;
    uint32_t dropped;
} bsc_writer_t;

void bsc_writer_init(bsc_writer_t *w, bool (*emit)(void *, const uint8_t *), void *ctx);
// Schreibt einen Eintrag aus zwei Teilen (Kopf und Proben). Einträge liegen nie
// über einer Seitengrenze.
bool bsc_writer_put(bsc_writer_t *w, bsc_rec_type_t type, const void *a, size_t a_len,
                    const void *b, size_t b_len, uint64_t t_us);
void bsc_writer_flush(bsc_writer_t *w, uint64_t t_us);

void bsc_page_seal(uint8_t *page, uint32_t session_id, uint32_t seq);
bool bsc_page_valid(const uint8_t *page, uint32_t session_id, uint32_t seq);
