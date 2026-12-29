#include "bascule.h"
#include "esp_log.h"
#include "esp_ota_ops.h"
#include "esp_pm.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"
#include "sdkconfig.h"
#include <stdatomic.h>

static const char *TAG = "start";
static _Atomic uint8_t s_faults;
void fault_set(uint8_t bit, bool on)
{
    if (on)
        atomic_fetch_or(&s_faults, bit);
    else
        atomic_fetch_and(&s_faults, (uint8_t)~bit);
}
uint8_t faults(void) { return atomic_load(&s_faults); }

void app_main(void)
{
    esp_err_t e = nvs_flash_init();
    if (e == ESP_ERR_NVS_NO_FREE_PAGES || e == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        nvs_flash_erase();
        e = nvs_flash_init();
    }
    if (e != ESP_OK)
        ESP_LOGE(TAG, "Einstellungen nicht lesbar: %s", esp_err_to_name(e));
#if CONFIG_PM_ENABLE
    const esp_pm_config_t pm = {.max_freq_mhz = 80, .min_freq_mhz = 40, .light_sleep_enable = false};
    ESP_ERROR_CHECK(esp_pm_configure(&pm));
#endif
    power_init();
    // Ein defektes Bauteil löst keinen Neustart aus: Der käme sofort wieder, leerte den
    // Akku und nähme der App die Möglichkeit, den Fehler zu zeigen.
    fault_set(FAULT_STORAGE, storage_init() != ESP_OK);
    if (source_init() != ESP_OK)
        fault_set(FAULT_IMU, true);
    ESP_ERROR_CHECK(recorder_init());

    bool radio = false, confirmed = false;
    for (uint32_t s = 0;; s++) {
        recorder_status_t now;
        recorder_status(&now);
        // Von Bewegung geweckt: Funk erst, wenn sie anhält.
        if (!radio && now.state != BSC_CHECKING && now.state != BSC_SLEEP) {
            radio = true;
            fault_set(FAULT_RADIO, ble_init() != ESP_OK);
        }
        // Eine neue Firmware gilt erst als gut, wenn Speicher, Sensor und Funk laufen.
        // Sonst nimmt der Bootloader beim nächsten Start wieder die alte.
        if (!confirmed && s >= 3 && !faults()) {
            confirmed = true;
            esp_ota_mark_app_valid_cancel_rollback();
        }
        if (recorder_wants_sleep())
            power_deep_sleep();
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}
