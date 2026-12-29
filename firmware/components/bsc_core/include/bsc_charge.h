// Laden anhalten, bevor der Akku zu warm wird. Der Laderegler schaltet selbst erst bei
// rund 60 °C ab; gemessen wird an seinem Fühler.
#pragma once
#include <stdbool.h>
#include <stdint.h>

// 38 µA durch einen NTC mit 10 kOhm bei 25 °C und B = 3435 K. Der Strom streut um 4 %,
// die Grenzen damit um gut 1 K.
#define BSC_CHARGE_HOT_MV 197    // 43 °C
#define BSC_CHARGE_COOL_MV 219   // 40 °C
#define BSC_CHARGE_INVALID_MV 95 // darunter: Kurzschluss, kein USB oder schon Sache des Reglers
#define BSC_CHARGE_CONFIRM_S 3
#define BSC_CHARGE_PAUSE_S 60

typedef struct {
    bool off;
    uint16_t hot_s, off_s, invalid_s;
} bsc_charge_t;

// Einmal je Sekunde. mv < 0 = Messung fehlgeschlagen. Ergebnis: true = Laden sperren.
bool bsc_charge_tick(bsc_charge_t *c, bool usb, int mv);
