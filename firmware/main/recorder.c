// Liest Sensoren, packt Seiten, schreibt sie weg. Drei Aufgaben, damit ein
// langsamer Flash nie den Bewegungssensor aufhält: Zwischen Messen und
// Schreiben liegen Puffer für mehrere Sekunden.
#include "bascule.h"
#include "esp_app_desc.h"
#include "esp_check.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "nvs.h"
#include "sdkconfig.h"
#include <string.h>

static const char *TAG = "aufnahme";
#define BUFFERS 32 // 64 KB, bei rund 6 KB/s etwa 10 Sekunden

static uint8_t s_pages[BUFFERS][BSC_PAGE_SIZE];
static QueueHandle_t s_free, s_full;
static SemaphoreHandle_t s_lock; // schützt alles hier unten
static bsc_writer_t s_writer;
static bsc_packer_t s_packer;
static bsc_fifo_t s_fifo;
static bsc_ride_state_t s_state;
static bsc_activity_t s_activity;
static recorder_status_t s_status;
static bool s_cmd_start, s_cmd_stop, s_storage_full, s_active;
static uint8_t s_role, s_sport;
static uint32_t s_start_unix;
static uint64_t s_start_us;

static void lock(void) { xSemaphoreTake(s_lock, portMAX_DELAY); }
static void unlock(void) { xSemaphoreGive(s_lock); }
static uint64_t now(void) { return (uint64_t)esp_timer_get_time(); }

static bool emit_page(void *ctx, const uint8_t *page)
{
    (void)ctx;
    uint8_t *b;
    if (xQueueReceive(s_free, &b, 0) != pdTRUE) {
        s_status.pages_dropped++;
        return false;
    }
    memcpy(b, page, BSC_PAGE_SIZE);
    xQueueSend(s_full, &b, portMAX_DELAY);
    return true;
}

static void put_event(bsc_event_t code, uint32_t value, uint32_t index)
{
    bsc_event_rec_t e = {.t_us = now(), .code = code, .value = value, .index = index};
    bsc_writer_put(&s_writer, BSC_REC_EVENT, &e, sizeof e, NULL, 0, now());
}

static void on_lost(void *ctx, uint32_t first, uint32_t n)
{
    (void)ctx;
    if (!s_active)
        return;
    s_status.samples_lost += n;
    put_event(BSC_EV_SAMPLES_LOST, n, first);
}

static void on_sample(void *ctx, uint32_t index, const bsc_imu_sample_t *s, const int16_t *hg)
{
    (void)ctx;
    bsc_activity_add(&s_activity, s->acc, 0.000488f);
    if (s_active)
        bsc_packer_sample(&s_packer, index, s, hg, now());
    ble_live_sample(index, s);
}

static void put_clock(void)
{
    if (!s_fifo.have_ts)
        return;
    bsc_clock_t c = {.index = s_fifo.last_ts_index, .index_ticks = s_fifo.last_ts_ticks};
    uint64_t before = now();
    c.now_ticks = source_ticks_now();
    c.now_us = (before + now()) / 2;
    bsc_writer_put(&s_writer, BSC_REC_CLOCK, &c, sizeof c, NULL, 0, now());
}

static void start_ride(void)
{
    uint32_t id = 0, unix_s = s_status.gnss.unix_s;
    storage_lock();
    bsc_store_result_t r = bsc_store_begin(&g_store, unix_s, s_role, s_sport, &id);
    storage_unlock();
    if (r != BSC_STORE_OK) {
        ESP_LOGE(TAG, "Ritt nicht angelegt (%d)", r);
        s_storage_full = r == BSC_STORE_FULL;
        s_state.state = BSC_READY;
        s_state.history = 0;
        return;
    }
    s_start_unix = unix_s;
    s_start_us = now();
    s_status.session_id = id;
    s_status.samples_lost = s_status.pages_dropped = 0;
    bsc_writer_init(&s_writer, emit_page, NULL);
    bsc_packer_init(&s_packer, &s_writer);
    bsc_meta_t m = {.role = s_role, .sport = s_sport, .odr_hz = BSC_ODR_HZ, .acc_g_per_lsb = 0.000488f,
                    .gyro_dps_per_lsb = 0.070f, .high_g_per_lsb = 0.003904f, .tick_us = source_tick_us()};
    esp_read_mac(m.device_id, ESP_MAC_BASE);
    strlcpy(m.firmware, esp_app_get_description()->version, sizeof m.firmware);
    bsc_writer_put(&s_writer, BSC_REC_META, &m, sizeof m, NULL, 0, now());
    s_active = true;
    ESP_LOGI(TAG, "Ritt %lu läuft", (unsigned long)id);
}

static void stop_ride(void)
{
    if (!s_active)
        return;
    uint32_t dropped = s_status.pages_dropped;
    bsc_packer_flush(&s_packer, now());
    if (dropped)
        put_event(BSC_EV_PAGES_DROPPED, dropped, 0);
    put_clock();
    put_event(BSC_EV_STOP, s_state.stop_reason, s_fifo.next_index);
    bsc_writer_flush(&s_writer, now());
    s_active = false;
    uint8_t *end = NULL; // Marke: ab hier abschließen
    xQueueSend(s_full, &end, portMAX_DELAY);
}

static void imu_task(void *arg)
{
    (void)arg;
    uint64_t next_s = now() + 1000000;
    while (true) {
        bool overrun = false;
        lock();
        esp_err_t e = source_poll(&s_fifo, &overrun);
        if (overrun && s_active)
            put_event(BSC_EV_FIFO_OVERRUN, 1, s_fifo.next_index);
        if (e == ESP_OK && now() >= next_s) {
            next_s += 1000000;
            bsc_inputs_t in = {.moving = bsc_activity_moving(&s_activity), .usb = power_usb(),
                               .app_connected = ble_connected(), .battery_low = power_battery_mv() < 3400,
                               .storage_full = s_storage_full, .cmd_start = s_cmd_start, .cmd_stop = s_cmd_stop};
            s_cmd_start = s_cmd_stop = false;
            bsc_state_t was = s_state.state, is = bsc_ride_state_tick(&s_state, &in);
            if (was != BSC_RECORDING && is == BSC_RECORDING)
                start_ride();
            else if (was == BSC_RECORDING && is != BSC_RECORDING)
                stop_ride();
            is = s_state.state;
            if (s_active) {
                put_clock();
                s_status.seconds = (uint32_t)((now() - s_start_us) / 1000000);
                if (!s_start_unix && s_status.gnss.unix_s) // GPS-Zeit kam erst unterwegs
                    s_start_unix = s_status.gnss.unix_s - s_status.seconds;
                if (s_status.seconds % 30 == 0) {
                    bsc_power_t p = {.t_us = now(), .battery_mv = power_battery_mv(), .temperature_c10 = source_temperature_c10()};
                    bsc_writer_put(&s_writer, BSC_REC_POWER, &p, sizeof p, NULL, 0, now());
                }
            }
            s_status.state = is;
            source_gnss_power(is == BSC_READY || is == BSC_RECORDING);
            power_led(is, s_storage_full || s_status.pages_dropped);
        }
        unlock();
        vTaskDelay(pdMS_TO_TICKS(e == ESP_OK ? 60 : 500)); // FIFO fasst rund 340 ms
    }
}

static void gnss_task(void *arg)
{
    (void)arg;
    bsc_gnss_t g;
    while (true) {
        if (!source_gnss_read(&g))
            continue;
        lock();
        s_status.gnss = g;
        if (s_active)
            bsc_writer_put(&s_writer, BSC_REC_GNSS, &g, sizeof g, NULL, 0, now());
        unlock();
    }
}

static void store_task(void *arg)
{
    (void)arg;
    uint8_t *b;
    while (true) {
        xQueueReceive(s_full, &b, portMAX_DELAY);
        storage_lock();
        if (b) {
            bsc_store_result_t r = bsc_store_append(&g_store, b);
            storage_unlock();
            xQueueSend(s_free, &b, portMAX_DELAY);
            if (r != BSC_STORE_OK) {
                if (!s_storage_full)
                    ESP_LOGE(TAG, "Seite nicht geschrieben (%d)", r);
                s_storage_full = true; // Zustandsautomat beendet den Ritt geordnet
            }
        } else {
            const uint32_t id = g_store.open >= 0 ? g_store.slots[g_store.open].id : 0;
            bsc_store_result_t r = bsc_store_end(&g_store, s_status.seconds, s_start_unix);
            const bsc_session_t *e = bsc_store_find(&g_store, id);
            ESP_LOGI(TAG, "Ritt %lu beendet: %lu Seiten, %lu s, %lu Proben fehlen, %lu Seiten verworfen (%d)", (unsigned long)id,
                     (unsigned long)(e ? e->page_count : 0), (unsigned long)s_status.seconds, (unsigned long)s_status.samples_lost,
                     (unsigned long)s_status.pages_dropped, r);
            storage_unlock();
        }
    }
}

esp_err_t recorder_init(void)
{
    s_lock = xSemaphoreCreateMutex();
    s_free = xQueueCreate(BUFFERS, sizeof(uint8_t *));
    s_full = xQueueCreate(BUFFERS + 1, sizeof(uint8_t *));
    for (int i = 0; i < BUFFERS; i++) {
        uint8_t *b = s_pages[i];
        xQueueSend(s_free, &b, 0);
    }
    nvs_handle_t h;
    if (nvs_open("bascule", NVS_READONLY, &h) == ESP_OK) {
        nvs_get_u8(h, "role", &s_role);
        nvs_get_u8(h, "sport", &s_sport);
        nvs_close(h);
    }
    bsc_ride_state_init(&s_state);
    s_fifo.sample = on_sample;
    s_fifo.lost = on_lost;
    bsc_fifo_init(&s_fifo, source_ticks_per_sample());
    xTaskCreatePinnedToCore(store_task, "store", 6144, NULL, 6, NULL, 1);
    xTaskCreatePinnedToCore(imu_task, "imu", 6144, NULL, 10, NULL, 1);
    xTaskCreatePinnedToCore(gnss_task, "gnss", 4096, NULL, 8, NULL, 1);
    return ESP_OK;
}

void recorder_status(recorder_status_t *out) { lock(); *out = s_status; unlock(); }
void recorder_command(bool start, bool stop) { lock(); s_cmd_start |= start; s_cmd_stop |= stop; unlock(); }
void recorder_marker(uint32_t v) { lock(); if (s_active) put_event(BSC_EV_MARKER, v, s_fifo.next_index); unlock(); }
void recorder_phone_time(uint64_t unix_ms)
{
    lock();
    bsc_phone_time_t t = {.t_us = now(), .unix_ms = unix_ms};
    if (s_active)
        bsc_writer_put(&s_writer, BSC_REC_PHONE_TIME, &t, sizeof t, NULL, 0, now());
    unlock();
}

static void save_u8(const char *key, uint8_t v)
{
    nvs_handle_t h;
    if (nvs_open("bascule", NVS_READWRITE, &h) == ESP_OK) {
        nvs_set_u8(h, key, v);
        nvs_commit(h);
        nvs_close(h);
    }
}
void recorder_set_role(uint8_t r) { if (r < BSC_ROLE_COUNT) { lock(); s_role = r; unlock(); save_u8("role", r); } }
void recorder_set_sport(uint8_t v) { if (v < BSC_SPORT_COUNT) { lock(); s_sport = v; unlock(); save_u8("sport", v); } }
uint8_t recorder_role(void) { return s_role; }
void recorder_storage_freed(void) { lock(); s_storage_full = false; s_status.pages_dropped = 0; unlock(); }

bool recorder_wants_sleep(void)
{
    lock();
    bool sleep = s_state.state == BSC_SLEEP && !s_active && uxQueueMessagesWaiting(s_full) == 0;
    if (sleep) {
        storage_lock(); // ist der letzte Ritt schon abgeschlossen?
        sleep = g_store.open < 0;
        storage_unlock();
    }
    if (!sleep)
        unlock();
    return sleep;
}
