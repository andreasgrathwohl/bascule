#pragma once
#include "bsc_imu_stream.h"
#include "bsc_ride_state.h"
#include "bsc_store.h"
#include "esp_err.h"

#define BSC_ODR_HZ 480

// ---- Quelle: echte Bauteile (source_hw.c) oder Simulation (source_sim.c) ----
esp_err_t source_init(void);
float source_ticks_per_sample(void);
float source_tick_us(void);
// Holt anstehende FIFO-Wörter und gibt sie an f weiter. Blockiert höchstens 200 ms.
esp_err_t source_poll(bsc_fifo_t *f, bool *overrun);
uint32_t source_ticks_now(void);
int16_t source_temperature_c10(void);
void source_gnss_power(bool on);
bool source_gnss_read(bsc_gnss_t *out); // blockiert höchstens 200 ms
void source_prepare_sleep(void);        // Bewegungssensor weckt über INT1

// ---- Speicher ----
esp_err_t storage_init(void);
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
void recorder_command(bool start, bool stop);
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
uint16_t power_battery_mv(void);
uint8_t power_battery_percent(uint16_t mv);
bool power_usb(void);
void power_led(bsc_state_t s, bool problem);
void power_deep_sleep(void);

// ---- Bluetooth ----
void ble_init(void);
bool ble_connected(void);
// Live-Bild für die App: 60 Hz, gemittelt. Kostet nichts, wenn niemand zuhört.
void ble_live_sample(uint32_t index, const bsc_imu_sample_t *s);
