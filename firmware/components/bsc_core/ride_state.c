#include "bsc_ride_state.h"
#include <math.h>
#include <string.h>

void bsc_ride_state_init(bsc_ride_state_t *s, bool woken)
{
    memset(s, 0, sizeof *s);
    s->state = woken ? BSC_CHECKING : BSC_READY;
}

static bsc_state_t stop(bsc_ride_state_t *s, bsc_stop_reason_t why, bsc_state_t to)
{
    s->stop_reason = why;
    s->history = 0;
    s->still_s = 0;
    return s->state = to;
}

bsc_state_t bsc_ride_state_tick(bsc_ride_state_t *s, const bsc_inputs_t *in)
{
    s->history = s->history << 1 | in->moving;
    s->still_s = in->moving ? 0 : s->still_s + 1;
    if (s->hold_off && s->still_s >= BSC_HOLD_OFF_S)
        s->hold_off = false;

    if (s->state == BSC_RECORDING) {
        if (in->usb)
            return stop(s, BSC_STOP_USB, BSC_DOCKED);
        if (in->battery_low)
            return stop(s, BSC_STOP_BATTERY, BSC_SLEEP);
        if (in->storage_full)
            return stop(s, BSC_STOP_FULL, BSC_READY);
        if (in->cmd_stop) {
            s->hold_off = true;
            return stop(s, BSC_STOP_APP, BSC_READY);
        }
        if (s->still_s >= BSC_STILL_STOP_S)
            return stop(s, BSC_STOP_STILL, BSC_READY);
        return s->state;
    }
    if (in->usb)
        return s->state = BSC_DOCKED;
    if (in->battery_low)
        return s->state = BSC_SLEEP;
    // Bleibt dabei, bis der Tiefschlaf beginnt: Bewegung weckt danach ohnehin.
    if (s->state == BSC_SLEEP && !in->app_connected && !in->cmd_start)
        return s->state;
    if (s->state == BSC_DOCKED || s->state == BSC_SLEEP) {
        s->history = 0;
        s->still_s = 0;
        s->state = BSC_READY;
    }
    if (s->state == BSC_CHECKING) {
        s->check_s++;
        if (__builtin_popcount(s->history & ((1u << BSC_CHECK_WINDOW_S) - 1)) >= BSC_CHECK_MOVING_S)
            s->state = BSC_READY; // die Sekunden bis hier zählen für den Ritt schon mit
        else if (s->check_s >= BSC_CHECK_WINDOW_S)
            s->state = BSC_SLEEP;
        return s->state;
    }

    uint32_t window = s->history & ((1u << BSC_START_WINDOW_S) - 1);
    bool riding = __builtin_popcount(window) >= BSC_START_MOVING_S && !s->hold_off;
    if (!in->storage_full && (in->cmd_start || riding)) {
        s->hold_off = false;
        s->still_s = 0;
        return s->state = BSC_RECORDING;
    }
    if (s->still_s >= BSC_STILL_SLEEP_S && !in->app_connected)
        s->state = BSC_SLEEP;
    return s->state;
}

void bsc_activity_add(bsc_activity_t *a, const int16_t acc[3], float g)
{
    float x = acc[0] * g, y = acc[1] * g, z = acc[2] * g;
    float m = sqrtf(x * x + y * y + z * z) - 1.0f;
    a->sum += m;
    a->sum2 += m * m;
    a->n++;
}

bool bsc_activity_moving(bsc_activity_t *a)
{
    if (!a->n)
        return false;
    float mean = a->sum / (float)a->n;
    float var = a->sum2 / (float)a->n - mean * mean;
    memset(a, 0, sizeof *a);
    // 0,04 g: Annahme zwischen Stehen (Atmen, Fliegen) und Schritt. Am Pferd prüfen.
    return var > 0.04f * 0.04f;
}
