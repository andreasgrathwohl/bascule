#pragma once
#include "bsc_imu_stream.h"
#include "bsc_ride_state.h"
#include "bsc_store.h"
#include "esp_err.h"

#define BSC_ODR_HZ 480

// ---- Gerätefehler: kein Grund für einen Neustart, die App soll sie zeigen können ----
enum { FAULT_STORAGE = 1, FAULT_IMU = 2, FAULT_RADIO = 4 };
void fault_set(uint8_t bit, bool on);
uint8_t faults(void);

// ---- Quelle: echte Bauteile (source_hw.c) oder Simulation (source_sim.c) ----
// Ein fehlender Bewegungssensor ist kein Fehler hier: source_poll versucht ihn weiter zu starten.
esp_err_t source_init(void);
float source_ticks_per_sample(void);
float source_tick_us(void);
enum { SOURCE_OVERRUN = 1, SOURCE_RESTARTED = 2 };
// Holt anstehende FIFO-Wörter und gibt sie an f weiter. Blockiert höchstens 300 ms.
esp_err_t source_poll(bsc_fifo_t *f, uint8_t *events);
uint32_t source_ticks_now(void);
int16_t source_temperature_c10(void);
void source_gnss_power(bool on);
bool source_gnss_read(bsc_gnss_t *out); // blockiert höchstens 200 ms
void source_prepare_sleep(void);        // Bewegungssensor weckt über INT1

// ---- Speicher ----
esp_err_t storage_init(void);
bool storage_ready(void);
esp_err_t storage_format(void); // löscht alles, dauert bis zu einer Minute
void storage_prepare_sleep(void);
void storage_lock(void);
void storage_unlock(void);
extern bsc_store_t g_store; // nur zwischen lock und unlock

// ---- Aufnahme ----
typedef struct {
    bsc_state_t state;
    uint32_t session_id;
    uint32_t seconds;
    uint32_t samples_lost;
    uint32_t pages_dropped;
    bsc_gnss_t gnss;
} recorder_status_t;

esp_err_t recorder_init(void);
void recorder_status(recorder_status_t *out);
typedef enum { START_OK, START_USB, START_FULL, START_FAULT, START_BATTERY } recorder_start_t;
recorder_start_t recorder_start(void); // sagt gleich, warum es nicht geht
void recorder_stop(void);
bool recorder_pause_for_format(bool on); // false = gerade nicht möglich
void recorder_reserve_ids(void);         // Rittnummern nach dem Einhängen nie neu vergeben
void recorder_marker(uint32_t value);
void recorder_phone_time(uint64_t unix_ms);
void recorder_set_role(uint8_t role);
void recorder_set_sport(uint8_t sport);
uint8_t recorder_role(void);
void recorder_storage_freed(void);
// true = darf schlafen; hält dann die Aufnahme an, bis der Chip neu startet.
bool recorder_wants_sleep(void);

// ---- Strom ----
void power_init(void);
uint16_t power_battery_mv(void); // 0 = unbekannt
bool power_battery_low(void);
bool power_woken_by_motion(void);
void power_charge_tick(void); // einmal je Sekunde: warmen Akku nicht weiter laden
uint8_t power_battery_percent(uint16_t mv);
bool power_usb(void);
void power_led(bsc_state_t s, bool problem);
void power_deep_sleep(void);

// ---- Bluetooth ----
esp_err_t ble_init(void);
bool ble_connected(void); // verschlüsselt und nicht seit Minuten stumm
// Live-Bild für die App: 60 Hz, gemittelt. Kostet nichts, wenn niemand zuhört.
void ble_live_sample(uint32_t index, const bsc_imu_sample_t *s);
