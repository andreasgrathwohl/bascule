// Bewegungssensor LSM6DSV16X oder LSM6DSV80X und GPS SAM-M10Q auf der Platine.
#include "bascule.h"
#include "board.h"
#include "bsc_ubx.h"
#include "driver/gpio.h"
#include "driver/spi_master.h"
#include "driver/uart.h"
#include "esp_check.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "lsm6dsv80x_reg.h"
#include <string.h>

static const char *TAG = "sensor";
#define GNSS_BAUD 115200
static spi_device_handle_t s_spi;
static stmdev_ctx_t s_imu;
// Beide Sensoren passen auf dieselben Pads. Nur der 80X hat den zweiten Messbereich bis 80 g;
// dessen Register sind beim 16X reserviert und bleiben unberührt.
#define LSM6DSV16X_ID 0x70
static bool s_high_g;
static volatile uint64_t s_pps_us;
static volatile bool s_gnss_on;
static volatile bool s_gnss_setup;

// Alles hier läuft in der imu-Aufgabe oder vor deren Start: kein Schloss nötig.
static int32_t reg_xfer(uint8_t reg, const uint8_t *tx, uint8_t *rx, uint16_t len)
{
    spi_transaction_ext_t t = {.base = {.addr = reg, .length = 8u * len, .tx_buffer = tx, .rxlength = 0, .rx_buffer = rx}};
    return spi_device_polling_transmit(s_spi, &t.base) == ESP_OK ? 0 : -1;
}
static int32_t reg_write(void *h, uint8_t reg, const uint8_t *d, uint16_t len) { (void)h; return reg_xfer(reg, d, NULL, len); }
static int32_t reg_read(void *h, uint8_t reg, uint8_t *d, uint16_t len)
{
    (void)h;
    // DMA schreibt in ganzen Wörtern; der Treiber der Bauteile reicht beliebige Zeiger.
    uint8_t buf[16] __attribute__((aligned(4)));
    if (len > sizeof buf || reg_xfer(reg | 0x80, NULL, buf, len))
        return -1;
    memcpy(d, buf, len);
    return 0;
}
static void delay_ms(uint32_t ms) { vTaskDelay(pdMS_TO_TICKS(ms) + 1); }

static int32_t imu_reset(void)
{
    if (s_high_g)
        return lsm6dsv80x_sw_reset(&s_imu);
    uint8_t v = 0;
    int32_t e = reg_write(NULL, LSM6DSV80X_CTRL1, &v, 1);
    e |= reg_write(NULL, LSM6DSV80X_CTRL2, &v, 1);
    delay_ms(5);
    v = 1; // SW_RESET, löscht sich selbst
    e |= reg_write(NULL, LSM6DSV80X_CTRL3, &v, 1);
    for (int i = 0; i < 10 && !e && (v & 1); i++) {
        delay_ms(1);
        e = reg_read(NULL, LSM6DSV80X_CTRL3, &v, 1);
    }
    return e ? e : v & 1;
}

static esp_err_t imu_start(void)
{
    uint8_t id = 0;
    lsm6dsv80x_get_device_id(&s_imu, &id);
    ESP_RETURN_ON_FALSE(id == LSM6DSV80X_ID || id == LSM6DSV16X_ID, ESP_ERR_NOT_FOUND, TAG, "Bewegungssensor antwortet mit 0x%02x", id);
    s_high_g = id == LSM6DSV80X_ID;
    int32_t e = imu_reset();
    e |= lsm6dsv80x_set_block_data_update(&s_imu, 1);
    e |= lsm6dsv80x_set_xl_full_scale(&s_imu, LSM6DSV80X_16g);
    e |= lsm6dsv80x_set_gy_full_scale(&s_imu, LSM6DSV80X_2000dps);
    if (s_high_g)
        e |= lsm6dsv80x_set_hg_xl_full_scale(&s_imu, LSM6DSV80X_80g);
    e |= lsm6dsv80x_set_timestamp(&s_imu, 1);
    e |= lsm6dsv80x_set_fifo_xl_batch(&s_imu, LSM6DSV80X_XL_BATCHED_AT_480Hz);
    e |= lsm6dsv80x_set_fifo_gy_batch(&s_imu, LSM6DSV80X_GY_BATCHED_AT_480Hz);
    if (s_high_g)
        e |= lsm6dsv80x_set_fifo_hg_xl_batch(&s_imu, 1);
    e |= lsm6dsv80x_set_fifo_timestamp_batch(&s_imu, LSM6DSV80X_TMSTMP_DEC_8);
    e |= lsm6dsv80x_set_fifo_mode(&s_imu, LSM6DSV80X_BYPASS_MODE); // leert den Puffer
    e |= lsm6dsv80x_xl_setup(&s_imu, LSM6DSV80X_ODR_AT_480Hz, LSM6DSV80X_XL_HIGH_PERFORMANCE_MD);
    e |= lsm6dsv80x_gy_setup(&s_imu, LSM6DSV80X_ODR_AT_480Hz, LSM6DSV80X_GY_HIGH_PERFORMANCE_MD);
    if (s_high_g)
        e |= lsm6dsv80x_set_hg_xl_data_rate(&s_imu, LSM6DSV80X_HG_XL_ODR_AT_480Hz, 1);
    delay_ms(100); // Einschwingen des Kreisels
    e |= lsm6dsv80x_set_fifo_mode(&s_imu, LSM6DSV80X_STREAM_MODE);
    return e ? ESP_FAIL : ESP_OK;
}

static void IRAM_ATTR on_pps(void *arg) { (void)arg; s_pps_us = (uint64_t)esp_timer_get_time(); }

esp_err_t source_init(void)
{
    const spi_bus_config_t bus = {.sclk_io_num = PIN_IMU_SCK, .mosi_io_num = PIN_IMU_MOSI, .miso_io_num = PIN_IMU_MISO,
                                  .quadwp_io_num = -1, .quadhd_io_num = -1};
    ESP_RETURN_ON_ERROR(spi_bus_initialize(SPI2_HOST, &bus, SPI_DMA_DISABLED), TAG, "Bus");
    const spi_device_interface_config_t dev = {.address_bits = 8, .mode = 3, .clock_speed_hz = 10 * 1000 * 1000,
                                               .spics_io_num = PIN_IMU_CS, .queue_size = 1};
    ESP_RETURN_ON_ERROR(spi_bus_add_device(SPI2_HOST, &dev, &s_spi), TAG, "Gerät");
    s_imu = (stmdev_ctx_t){.write_reg = reg_write, .read_reg = reg_read, .mdelay = delay_ms};
    delay_ms(20);
    ESP_RETURN_ON_ERROR(imu_start(), TAG, "Bewegungssensor");

    const gpio_config_t en = {.pin_bit_mask = 1ULL << PIN_GNSS_EN, .mode = GPIO_MODE_OUTPUT};
    ESP_RETURN_ON_ERROR(gpio_config(&en), TAG, "GPS-Schalter");
    gpio_set_level(PIN_GNSS_EN, 0);
    const uart_config_t uart = {.baud_rate = 9600, .data_bits = UART_DATA_8_BITS, .parity = UART_PARITY_DISABLE,
                                .stop_bits = UART_STOP_BITS_1, .source_clk = UART_SCLK_XTAL};
    ESP_RETURN_ON_ERROR(uart_driver_install(UART_NUM_1, 2048, 0, 0, NULL, 0), TAG, "UART");
    ESP_RETURN_ON_ERROR(uart_param_config(UART_NUM_1, &uart), TAG, "UART");
    ESP_RETURN_ON_ERROR(uart_set_pin(UART_NUM_1, PIN_GNSS_TX, PIN_GNSS_RX, -1, -1), TAG, "UART");
    uart_set_line_inverse(UART_NUM_1, UART_SIGNAL_TXD_INV); // low, solange das GPS aus ist
    const gpio_config_t pps = {.pin_bit_mask = 1ULL << PIN_GNSS_PPS, .mode = GPIO_MODE_INPUT, .pull_down_en = GPIO_PULLDOWN_ENABLE, .intr_type = GPIO_INTR_POSEDGE};
    ESP_RETURN_ON_ERROR(gpio_config(&pps), TAG, "PPS");
    ESP_RETURN_ON_ERROR(gpio_install_isr_service(ESP_INTR_FLAG_IRAM), TAG, "PPS");
    return gpio_isr_handler_add(PIN_GNSS_PPS, on_pps, NULL);
}

float source_ticks_per_sample(void) { return 1e6f / (BSC_ODR_HZ * 21.75f); }
float source_tick_us(void) { return 21.75f; }

esp_err_t source_poll(bsc_fifo_t *f, bool *overrun)
{
    static uint8_t errors;
    lsm6dsv80x_fifo_status_t st;
    int32_t e = lsm6dsv80x_get_fifo_status(&s_imu, &st);
    if (!e) {
        *overrun = st.fifo_ovr;
        for (uint16_t n = st.fifo_level; n && !e; n--) {
            uint8_t w[7];
            e = reg_read(NULL, LSM6DSV80X_FIFO_DATA_OUT_TAG, w, 7);
            if (!e) // Kennung in Bit 7:3, Zähler in Bit 2:1
                bsc_fifo_word(f, w[0] >> 3, w[0] >> 1 & 3, w + 1);
        }
    }
    if (!e) {
        errors = 0;
        return ESP_OK;
    }
    // Hängt der Sensor, neu aufsetzen. Der Zeittakt beginnt dabei von vorn.
    if (++errors >= 3 && imu_start() == ESP_OK) {
        ESP_LOGW(TAG, "Bewegungssensor neu gestartet");
        f->have_ts = f->slot_open = false;
        errors = 0;
    }
    return ESP_FAIL;
}

uint32_t source_ticks_now(void)
{
    uint32_t t = 0;
    lsm6dsv80x_get_timestamp_raw(&s_imu, &t);
    return t;
}

int16_t source_temperature_c10(void)
{
    int16_t raw = 0;
    lsm6dsv80x_get_temperature_raw(&s_imu, &raw);
    return (int16_t)(250 + raw * 10 / 256);
}

void source_gnss_power(bool on)
{
    if (on == s_gnss_on)
        return;
    // Aus: Sendeleitung auf low, sonst speist sie das GPS über seine Schutzdioden.
    if (!on)
        uart_set_line_inverse(UART_NUM_1, UART_SIGNAL_TXD_INV);
    // Der Zeitpuls darf beim Start des GPS nicht nach unten gezogen werden.
    gpio_set_pull_mode(PIN_GNSS_PPS, on ? GPIO_FLOATING : GPIO_PULLDOWN_ONLY);
    gpio_set_level(PIN_GNSS_EN, on);
    if (on)
        uart_set_line_inverse(UART_NUM_1, UART_SIGNAL_INV_DISABLE);
    s_gnss_setup = on;
    s_gnss_on = on;
    s_pps_us = 0;
}

static void gnss_configure(void)
{
    // Nach jedem Einschalten stehen 9600 Baud und Textausgabe an.
    uint8_t msg[80];
    size_t n = bsc_ubx_config(msg, sizeof msg, GNSS_BAUD, 100);
    delay_ms(500);
    uart_set_baudrate(UART_NUM_1, 9600);
    uart_write_bytes(UART_NUM_1, msg, n);
    uart_wait_tx_done(UART_NUM_1, pdMS_TO_TICKS(200));
    delay_ms(100);
    uart_set_baudrate(UART_NUM_1, GNSS_BAUD);
    uart_flush_input(UART_NUM_1);
    uart_write_bytes(UART_NUM_1, msg, n); // falls das GPS schon schnell lief
}

bool source_gnss_read(bsc_gnss_t *out)
{
    static bsc_ubx_t u;
    static uint64_t last_us;
    uint8_t b[64];
    if (!s_gnss_on) {
        vTaskDelay(pdMS_TO_TICKS(200));
        return false;
    }
    uint64_t now = (uint64_t)esp_timer_get_time();
    // Bleibt das GPS drei Sekunden stumm, neu einstellen.
    if (s_gnss_setup || now - last_us > 3000000) {
        s_gnss_setup = false;
        gnss_configure();
        last_us = (uint64_t)esp_timer_get_time();
    }
    // Einzeln bis zum Ende der Nachricht lesen, sonst ginge die nächste verloren.
    if (uart_read_bytes(UART_NUM_1, b, 1, pdMS_TO_TICKS(200)) != 1)
        return false;
    do {
        if (bsc_ubx_byte(&u, b[0]) && bsc_ubx_pvt(&u, out)) {
            last_us = out->rx_us = (uint64_t)esp_timer_get_time();
            out->pps_us = s_pps_us;
            return true;
        }
    } while (uart_read_bytes(UART_NUM_1, b, 1, 0) == 1);
    return false;
}

void source_prepare_sleep(void)
{
    lsm6dsv80x_set_fifo_mode(&s_imu, LSM6DSV80X_BYPASS_MODE);
    if (s_high_g)
        lsm6dsv80x_set_hg_xl_data_rate(&s_imu, LSM6DSV80X_HG_XL_ODR_OFF, 0);
    lsm6dsv80x_gy_setup(&s_imu, LSM6DSV80X_ODR_OFF, LSM6DSV80X_GY_HIGH_PERFORMANCE_MD);
    lsm6dsv80x_xl_setup(&s_imu, LSM6DSV80X_ODR_AT_60Hz, LSM6DSV80X_XL_LOW_POWER_2_AVG_MD);
    // Schwelle in Schritten von 31,25 mg: 3 = rund 94 mg. Am Pferd nachstellen.
    const lsm6dsv80x_act_thresholds_t t = {.inactivity_cfg = {.wu_inact_ths_w = 2}, .inactivity_ths = 3, .threshold = 3, .duration = 1};
    lsm6dsv80x_set_act_thresholds(&s_imu, &t);
    const lsm6dsv80x_pin_int_route_t r = {.wakeup = 1};
    lsm6dsv80x_set_pin_int1_route(&s_imu, &r);
    const lsm6dsv80x_interrupt_mode_t m = {.enable = 1, .lir = 0};
    lsm6dsv80x_set_interrupt_enable(&s_imu, m);
}
