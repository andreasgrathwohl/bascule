// Wann wird aufgenommen? Ohne Taster entscheiden Bewegung, USB und App.
#pragma once
#include "bsc_format.h"

typedef enum {
    BSC_SLEEP = 0,  // nur der Bewegungssensor wacht
    BSC_READY,      // wach, GPS sucht, App kann koppeln
    BSC_RECORDING,
    BSC_DOCKED,     // am USB: laden und übertragen
    BSC_CHECKING,   // von Bewegung geweckt: Funk und GPS bleiben aus, bis sie anhält
} bsc_state_t;

typedef enum {
    BSC_STOP_STILL = 1,
    BSC_STOP_APP = 2,
    BSC_STOP_USB = 3,
    BSC_STOP_BATTERY = 4,
    BSC_STOP_FULL = 5,
} bsc_stop_reason_t;

typedef struct {
    bool moving;       // in dieser Sekunde Bewegung wie im Schritt oder mehr
    bool usb;
    bool app_connected;
    bool battery_low;
    bool storage_full;
    bool cmd_start, cmd_stop;
} bsc_inputs_t;

typedef struct {
    bsc_state_t state;
    uint32_t history;  // je Bit eine Sekunde, 1 = Bewegung
    uint32_t still_s;
    uint32_t check_s;
    bool hold_off;     // nach Stopp aus der App nicht gleich wieder starten
    bsc_stop_reason_t stop_reason;
} bsc_ride_state_t;

#define BSC_START_WINDOW_S 20
#define BSC_START_MOVING_S 14
#define BSC_STILL_STOP_S 300
#define BSC_STILL_SLEEP_S 300
#define BSC_HOLD_OFF_S 60
#define BSC_CHECK_WINDOW_S 15
#define BSC_CHECK_MOVING_S 5

// woken = Bewegung hat aus dem Tiefschlaf geweckt.
void bsc_ride_state_init(bsc_ride_state_t *s, bool woken);
// Einmal je Sekunde.
bsc_state_t bsc_ride_state_tick(bsc_ride_state_t *s, const bsc_inputs_t *in);

// Bewegung aus der Streuung der Beschleunigung einer Sekunde.
typedef struct { float sum, sum2; uint32_t n; } bsc_activity_t;
void bsc_activity_add(bsc_activity_t *a, const int16_t acc[3], float g_per_lsb);
bool bsc_activity_moving(bsc_activity_t *a); // wertet aus und beginnt neu
