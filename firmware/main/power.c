#include "bascule.h"
#include "board.h"
#include "bsc_charge.h"
#include "driver/gpio.h"
#include "driver/ledc.h"
#include "driver/rtc_io.h"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_log.h"
#include "esp_sleep.h"
#include "esp_attr.h"
#include "hal/usb_serial_jtag_ll.h"
#include "sdkconfig.h"

#if !CONFIG_BSC_SIMULATION && !CONFIG_BSC_DEVBOARD
static adc_oneshot_unit_handle_t s_adc;
static adc_cali_handle_t s_cali, s_cali_temp;

// Fällt die Messung aus, läuft alles andere weiter.
static void adc_init(void)
{
    const adc_oneshot_unit_init_cfg_t unit = {.unit_id = ADC_UNIT_1};
    if (adc_oneshot_new_unit(&unit, &s_adc) != ESP_OK) {
        s_adc = NULL;
        ESP_LOGE("strom", "Messwandler startet nicht");
        return;
    }
    const adc_oneshot_chan_cfg_t bat = {.atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_DEFAULT};
    const adc_cali_curve_fitting_config_t bat_cali = {.unit_id = ADC_UNIT_1, .chan = ADC_CHANNEL_3, .atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_DEFAULT};
    if (adc_oneshot_config_channel(s_adc, ADC_CHANNEL_3, &bat) != ESP_OK || adc_cali_create_scheme_curve_fitting(&bat_cali, &s_cali) != ESP_OK)
        s_cali = NULL; // GPIO 4
    const adc_oneshot_chan_cfg_t temp = {.atten = ADC_ATTEN_DB_2_5, .bitwidth = ADC_BITWIDTH_DEFAULT};
    const adc_cali_curve_fitting_config_t temp_cali = {.unit_id = ADC_UNIT_1, .chan = ADC_CHANNEL_0, .atten = ADC_ATTEN_DB_2_5, .bitwidth = ADC_BITWIDTH_DEFAULT};
    if (adc_oneshot_config_channel(s_adc, ADC_CHANNEL_0, &temp) != ESP_OK || adc_cali_create_scheme_curve_fitting(&temp_cali, &s_cali_temp) != ESP_OK)
        s_cali_temp = NULL; // GPIO 1
}

// Millivolt am Pin oder -1
static int measure(adc_channel_t chan, adc_cali_handle_t cali)
{
    int raw, mv;
    return s_adc && cali && adc_oneshot_read(s_adc, chan, &raw) == ESP_OK && adc_cali_raw_to_voltage(cali, raw, &mv) == ESP_OK ? mv : -1;
}
#endif

#define LOW_MV 3400
#define LOW_RECOVERED_MV 3550
// Ohne Last erholt sich ein leerer Akku um einige Zehntel Volt. Ohne diese Merkhilfe
// weckte ihn jede Bewegung wieder, bis er tiefentladen ist.
static RTC_DATA_ATTR bool s_was_low;

void power_init(void)
{
#if !CONFIG_BSC_SIMULATION
#if !CONFIG_BSC_DEVBOARD
    gpio_set_level(PIN_CHARGE_OFF, 0);
    const gpio_config_t charge = {.pin_bit_mask = 1ULL << PIN_CHARGE_OFF, .mode = GPIO_MODE_OUTPUT};
    ESP_ERROR_CHECK(gpio_config(&charge));
    adc_init();
#endif
    const gpio_config_t usb = {.pin_bit_mask = 1ULL << PIN_USB_SENSE, .mode = GPIO_MODE_INPUT, .pull_down_en = USB_SENSE_PULLDOWN ? GPIO_PULLDOWN_ENABLE : GPIO_PULLDOWN_DISABLE};
    ESP_ERROR_CHECK(gpio_config(&usb));
    const ledc_timer_config_t t = {.speed_mode = LEDC_LOW_SPEED_MODE, .duty_resolution = LEDC_TIMER_10_BIT, .freq_hz = 1000, .clk_cfg = LEDC_AUTO_CLK};
    ESP_ERROR_CHECK(ledc_timer_config(&t));
    const ledc_channel_config_t c = {.gpio_num = PIN_LED, .speed_mode = LEDC_LOW_SPEED_MODE, .channel = LEDC_CHANNEL_0};
    ESP_ERROR_CHECK(ledc_channel_config(&c));
#endif
}

uint16_t power_battery_mv(void)
{
#if CONFIG_BSC_SIMULATION || CONFIG_BSC_DEVBOARD
    return 3950; // kein Akku angeschlossen
#else
    static uint32_t smooth; // Funk zieht kurz die Spannung herunter
    const int mv = measure(ADC_CHANNEL_3, s_cali);
    if (mv >= 0)
        smooth = smooth ? (smooth * 7 + (uint32_t)mv * 2) / 8 : (uint32_t)mv * 2;
    return (uint16_t)smooth;
#endif
}

bool power_battery_low(void)
{
    const uint16_t mv = power_battery_mv();
    if (!mv)
        return false; // Messung defekt: Der Laderegler trennt den Akku notfalls selbst.
    if (mv < LOW_MV)
        s_was_low = true;
    else if (mv >= LOW_RECOVERED_MV)
        s_was_low = false;
    return s_was_low;
}

void power_charge_tick(void)
{
#if !CONFIG_BSC_SIMULATION && !CONFIG_BSC_DEVBOARD
    static bsc_charge_t c;
    const bool was = c.off, off = bsc_charge_tick(&c, power_usb(), measure(ADC_CHANNEL_0, s_cali_temp));
    gpio_set_level(PIN_CHARGE_OFF, off);
    if (off != was)
        ESP_LOGW("strom", "%s", off ? "Akku warm, Laden angehalten" : "Laden wieder frei");
#endif
}

bool power_woken_by_motion(void)
{
    const esp_sleep_wakeup_cause_t why = esp_sleep_get_wakeup_cause();
    if (why == ESP_SLEEP_WAKEUP_EXT1)
        return !(esp_sleep_get_ext1_wakeup_status() & 1ULL << PIN_USB_SENSE);
    return why == ESP_SLEEP_WAKEUP_TIMER; // stiller Versuch mit einem gestörten Sensor
}

uint8_t power_battery_percent(uint16_t mv)
{
    // Typische LiPo-Kurve; mit dem echten Akku nachmessen.
    static const struct { uint16_t mv; uint8_t pct; } c[] = {{3400, 0}, {3600, 10}, {3700, 25}, {3770, 45}, {3870, 65}, {4000, 85}, {4150, 100}};
    if (mv <= c[0].mv)
        return 0;
    for (unsigned i = 1; i < sizeof c / sizeof c[0]; i++)
        if (mv < c[i].mv)
            return (uint8_t)(c[i - 1].pct + (mv - c[i - 1].mv) * (c[i].pct - c[i - 1].pct) / (c[i].mv - c[i - 1].mv));
    return 100;
}

bool power_usb(void)
{
#if CONFIG_BSC_SIMULATION
    return false;
#else
    return gpio_get_level(PIN_USB_SENSE);
#endif
}

void power_led(bsc_state_t s, bool problem)
{
#if CONFIG_BSC_SIMULATION
    (void)s; (void)problem;
#else
    // Aufruf je Sekunde: Aufnahme blinkt alle 4 s kurz, Laden leuchtet
    // schwach, ein Problem blinkt jede zweite Sekunde.
    static uint32_t n;
    n++;
    uint32_t duty = problem ? (n % 2 ? 600 : 0) : s == BSC_RECORDING ? (n % 4 ? 0 : 200) : s == BSC_READY ? (n % 2 ? 60 : 0) : s == BSC_DOCKED ? 40 : 0;
    ledc_set_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0, duty);
    ledc_update_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0);
#endif
}

void power_deep_sleep(void)
{
    ESP_LOGI("strom", "Tiefschlaf, Bewegung oder USB weckt");
    source_gnss_power(false);
    source_prepare_sleep();
    storage_prepare_sleep();
#if !CONFIG_BSC_SIMULATION
    rtc_gpio_pullup_dis(PIN_USB_SENSE);
    if (USB_SENSE_PULLDOWN)
        rtc_gpio_pulldown_en(PIN_USB_SENSE);
    else
        rtc_gpio_pulldown_dis(PIN_USB_SENSE);
    // Leerer Akku: nur noch das Ladekabel weckt, sonst zieht jede Bewegung weiter.
    uint64_t pins = 1ULL << PIN_USB_SENSE;
    if (!power_battery_low()) {
        if (faults() & FAULT_IMU) // kann nicht wecken; stündlich nachsehen, ob er wieder geht
            esp_sleep_enable_timer_wakeup(3600ULL * 1000000);
        else
            pins |= 1ULL << PIN_IMU_INT1;
    }
    ESP_ERROR_CHECK(esp_sleep_enable_ext1_wakeup(pins, ESP_EXT1_WAKEUP_ANY_HIGH));
#if !CONFIG_BSC_DEVBOARD
    gpio_set_level(PIN_CHARGE_OFF, 0);
#endif
    // Der Widerstand an D+ speiste sonst über die USB-Buchse den Fühler für „USB steckt“.
    // Nach dem Aufwachen stellt der Neustart den Grundzustand her.
    const usb_serial_jtag_pull_override_vals_t none = {0};
    usb_serial_jtag_ll_phy_enable_pull_override(&none);
#endif
    esp_deep_sleep_start();
}
