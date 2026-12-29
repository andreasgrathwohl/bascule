// Künstlicher Ritt zum Entwickeln ohne Bauteile. Bekannte Werte, damit das
// Auslesen am Ende geprüft werden kann. Kein Modell eines echten Pferds.
#include "bascule.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "sdkconfig.h"
#include <math.h>
#include <string.h>

#define TPS 95.7854f
#define GAP_AT 12000u // nach 25 s fehlen absichtlich 37 Proben
#define GAP_LEN 37u
static uint32_t s_i;
static uint64_t s_t0;
static bool s_stop_sent;

esp_err_t source_init(void) { s_t0 = (uint64_t)esp_timer_get_time(); return ESP_OK; }
float source_ticks_per_sample(void) { return TPS; }
float source_tick_us(void) { return 21.75f; }
static uint64_t age(void) { return (uint64_t)esp_timer_get_time() - s_t0; }
uint32_t source_ticks_now(void) { return (uint32_t)((double)age() / 1e6 * BSC_ODR_HZ * TPS); }

static void word(bsc_fifo_t *f, uint8_t tag, uint32_t i, const void *d, size_t n)
{
    uint8_t b[6] = {0};
    memcpy(b, d, n);
    bsc_fifo_word(f, tag, i & 3, b);
}

esp_err_t source_poll(bsc_fifo_t *f, bool *overrun)
{
    *overrun = false;
    const uint32_t end = 14u * BSC_ODR_HZ + CONFIG_BSC_SIM_RIDE_S * BSC_ODR_HZ;
    for (uint32_t due = (uint32_t)(age() * BSC_ODR_HZ / 1000000); s_i < due; s_i++) {
        if (s_i >= GAP_AT && s_i < GAP_AT + GAP_LEN)
            continue;
        float t = (float)s_i / BSC_ODR_HZ;
        // 20 s Schritt, 20 s Trab, danach Galopp mit einem Sprung alle 8 s.
        float hz = t < 20 ? 1.8f : t < 40 ? 2.8f : 1.65f;
        float amp = t < 20 ? 0.15f : t < 40 ? 0.7f : 0.8f;
        if (s_i >= end)
            amp = 0;
        float az = 1 + amp * sinf(2 * (float)M_PI * fmodf(t * hz, 1));
        float ax = 0.3f * amp * cosf(2 * (float)M_PI * fmodf(t * hz, 1));
        float since = t > 40 ? fmodf(t - 40, 8) : 9;
        float peak = since < 0.02f && s_i < end ? 24.0f : az; // Landung über 16 g
        int16_t gy[3] = {(int16_t)(amp * 900), (int16_t)(ax * 1000), (int16_t)(t < 30 ? 200 : -200)};
        int16_t xl[3] = {(int16_t)(ax / 0.000488f), 0, (int16_t)fminf(peak / 0.000488f, 32767)};
        int16_t hg[3] = {(int16_t)(ax / 0.003904f), 0, (int16_t)(peak / 0.003904f)};
        if (s_i % 8 == 0) {
            uint32_t ticks = (uint32_t)((double)s_i * (double)TPS);
            word(f, 0x04, s_i, &ticks, 4);
        }
        word(f, 0x01, s_i, gy, 6);
        word(f, 0x02, s_i, xl, 6);
        word(f, 0x1d, s_i, hg, 6);
    }
    return ESP_OK;
}

int16_t source_temperature_c10(void) { return 215; }
void source_gnss_power(bool on) { (void)on; }
void source_prepare_sleep(void) {}

bool source_gnss_read(bsc_gnss_t *g)
{
    vTaskDelay(pdMS_TO_TICKS(100));
    if (!s_stop_sent && age() > (14ull + CONFIG_BSC_SIM_RIDE_S) * 1000000) {
        s_stop_sent = true;
        recorder_command(false, true);
    }
    double t = (double)age() / 1e6, a = t * 5.0 / 20.0; // Zirkel, 20 m Radius, 5 m/s
    *g = (bsc_gnss_t){.rx_us = (uint64_t)esp_timer_get_time(), .unix_s = 1798531200u + (uint32_t)t, .fix = 3, .satellites = 18, .valid = 7,
                      .lat_e7 = (int32_t)(20 * sin(a) / 111320 * 1e7), .lon_e7 = (int32_t)(20 * cos(a) / 111320 * 1e7),
                      .vel_n_mms = (int32_t)(5000 * cos(a)), .vel_e_mms = (int32_t)(-5000 * sin(a)), .h_acc_mm = 1500, .v_acc_mm = 2500, .s_acc_mms = 100};
    g->itow_ms = (uint32_t)(t * 1000);
    return true;
}
