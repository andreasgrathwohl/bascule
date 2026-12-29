#include "bsc_charge.h"

bool bsc_charge_tick(bsc_charge_t *c, bool usb, int mv)
{
    if (!usb) {
        *c = (bsc_charge_t){0};
        return false;
    }
    if (c->off && c->off_s < UINT16_MAX)
        c->off_s++;
    if (mv < BSC_CHARGE_INVALID_MV) {
        // Unglaubwürdig: Der Schutz des Reglers gilt weiter. Eine defekte Messung darf
        // das Laden nie dauerhaft sperren.
        c->hot_s = 0;
        if (c->off && ++c->invalid_s >= BSC_CHARGE_PAUSE_S)
            *c = (bsc_charge_t){0};
        return c->off;
    }
    c->invalid_s = 0;
    if (!c->off) {
        c->hot_s = mv <= BSC_CHARGE_HOT_MV ? c->hot_s + 1 : 0;
        if (c->hot_s >= BSC_CHARGE_CONFIRM_S)
            *c = (bsc_charge_t){.off = true};
    } else if (mv >= BSC_CHARGE_COOL_MV && c->off_s >= BSC_CHARGE_PAUSE_S) {
        // Jedes Wiedereinschalten startet den 6-Stunden-Wächter des Reglers neu, deshalb selten.
        *c = (bsc_charge_t){0};
    }
    return c->off;
}
