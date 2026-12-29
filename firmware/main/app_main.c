#include "bascule.h"
#include "esp_log.h"
#include "esp_pm.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"
#include "sdkconfig.h"

void app_main(void)
{
    esp_err_t e = nvs_flash_init();
    if (e == ESP_ERR_NVS_NO_FREE_PAGES || e == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        e = nvs_flash_init();
    }
    ESP_ERROR_CHECK(e);
#if CONFIG_PM_ENABLE
    const esp_pm_config_t pm = {.max_freq_mhz = 80, .min_freq_mhz = 40, .light_sleep_enable = false};
    ESP_ERROR_CHECK(esp_pm_configure(&pm));
#endif
    power_init();
    ESP_ERROR_CHECK(storage_init());
    ESP_ERROR_CHECK(source_init());
    ESP_ERROR_CHECK(recorder_init());
    ble_init();
    while (true) {
        vTaskDelay(pdMS_TO_TICKS(1000));
        if (recorder_wants_sleep())
            power_deep_sleep();
    }
}
