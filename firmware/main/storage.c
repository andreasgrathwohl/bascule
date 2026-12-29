#include "bascule.h"
#include "board.h"
#include "esp_check.h"
#include "esp_log.h"
#include "esp_partition.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "sdkconfig.h"
#include <string.h>

static const char *TAG = "speicher";
bsc_store_t g_store;
static SemaphoreHandle_t s_lock;
static volatile bool s_ready;

void storage_lock(void) { xSemaphoreTake(s_lock, portMAX_DELAY); }
void storage_unlock(void) { xSemaphoreGive(s_lock); }
bool storage_ready(void) { return s_ready; }

#if CONFIG_BSC_SIMULATION
// Je 4-KB-Sektor eine Seite: einfach statt sparsam, nur zum Entwickeln.
#define SECTOR 4096u
static const esp_partition_t *s_part;
static bool part_read(void *c, uint32_t p, uint8_t *b) { (void)c; return esp_partition_read(s_part, p * SECTOR, b, BSC_PAGE_SIZE) == ESP_OK; }
static bool part_write(void *c, uint32_t p, const uint8_t *b)
{
    (void)c;
    return esp_partition_erase_range(s_part, p * SECTOR, SECTOR) == ESP_OK &&
           esp_partition_write(s_part, p * SECTOR, b, BSC_PAGE_SIZE) == ESP_OK;
}
static bool part_sync(void *c) { (void)c; return true; }

static esp_err_t open_device(bsc_device_t *d)
{
    s_part = esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_ANY, "rides");
    ESP_RETURN_ON_FALSE(s_part, ESP_ERR_NOT_FOUND, TAG, "Partition rides fehlt");
    *d = (bsc_device_t){NULL, part_read, part_write, part_sync, s_part->size / SECTOR};
    return ESP_OK;
}
static esp_err_t erase_device(void) { return esp_partition_erase_range(s_part, 0, s_part->size); }
void storage_prepare_sleep(void) {}
#else
#include "driver/spi_master.h"
#include "esp_rom_sys.h"
#include "spi_nand_flash.h"

static spi_nand_flash_device_t *s_nand;
static spi_device_handle_t s_spi;
DMA_ATTR static uint8_t s_dma[BSC_PAGE_SIZE]; // Aufrufer müssen nicht an DMA denken

static bool nand_read(void *c, uint32_t p, uint8_t *b)
{
    (void)c;
    if (spi_nand_flash_read_page(s_nand, s_dma, p) != ESP_OK)
        return false;
    memcpy(b, s_dma, BSC_PAGE_SIZE);
    return true;
}
static bool nand_write(void *c, uint32_t p, const uint8_t *b)
{
    (void)c;
    memcpy(s_dma, b, BSC_PAGE_SIZE);
    return spi_nand_flash_write_page(s_nand, s_dma, p) == ESP_OK;
}
static bool nand_sync(void *c) { (void)c; return spi_nand_flash_sync(s_nand) == ESP_OK; }

// Ein Befehl ohne Adresse und Daten, am Treiber vorbei
static esp_err_t nand_command(uint8_t op)
{
    spi_transaction_ext_t t = {.base = {.flags = SPI_TRANS_VARIABLE_CMD, .cmd = op}, .command_bits = 8};
    return spi_device_polling_transmit(s_spi, &t.base);
}

static esp_err_t open_bus(void)
{
    if (s_spi)
        return ESP_OK;
    const spi_bus_config_t bus = {.sclk_io_num = PIN_NAND_SCK, .mosi_io_num = PIN_NAND_MOSI, .miso_io_num = PIN_NAND_MISO,
                                  .quadwp_io_num = PIN_NAND_WP, .quadhd_io_num = PIN_NAND_HOLD, .max_transfer_sz = 4096};
    ESP_RETURN_ON_ERROR(spi_bus_initialize(SPI3_HOST, &bus, SPI_DMA_CH_AUTO), TAG, "Bus");
    const spi_device_interface_config_t dev = {.clock_speed_hz = 40 * 1000 * 1000, .spics_io_num = PIN_NAND_CS,
                                               .queue_size = 4, .flags = SPI_DEVICE_HALFDUPLEX};
    esp_err_t e = spi_bus_add_device(SPI3_HOST, &dev, &s_spi);
    if (e != ESP_OK) {
        s_spi = NULL;
        spi_bus_free(SPI3_HOST);
    }
    return e;
}

static esp_err_t open_nand(void)
{
    if (s_nand) {
        spi_nand_flash_deinit_device(s_nand);
        s_nand = NULL;
    }
    spi_nand_flash_config_t cfg = {.device_handle = s_spi, .io_mode = SPI_NAND_IO_MODE_SIO, .flags = SPI_DEVICE_HALFDUPLEX};
    esp_err_t e = ESP_FAIL;
    for (int i = 0; i < 3 && e != ESP_OK; i++) {
        // Aus dem tiefsten Schlaf holen; bis zur ersten Antwort braucht er 1,5 ms.
        nand_command(0xab);
        esp_rom_delay_us(2000);
        e = spi_nand_flash_init_device(&cfg, &s_nand);
    }
    if (e != ESP_OK)
        s_nand = NULL;
    return e;
}

static esp_err_t open_device(bsc_device_t *d)
{
    ESP_RETURN_ON_ERROR(open_bus(), TAG, "Bus");
    ESP_RETURN_ON_ERROR(open_nand(), TAG, "NAND nicht erkannt");
    uint32_t size = 0, pages = 0;
    ESP_RETURN_ON_ERROR(spi_nand_flash_get_page_size(s_nand, &size), TAG, "Seitengröße");
    ESP_RETURN_ON_FALSE(size == BSC_PAGE_SIZE, ESP_ERR_NOT_SUPPORTED, TAG, "Seiten mit %lu Byte", (unsigned long)size);
    ESP_RETURN_ON_ERROR(spi_nand_flash_get_page_count(s_nand, &pages), TAG, "Seitenzahl");
    *d = (bsc_device_t){NULL, nand_read, nand_write, nand_sync, pages};
    return ESP_OK;
}

static esp_err_t erase_device(void)
{
    if (!s_nand)
        ESP_RETURN_ON_ERROR(open_bus() ?: open_nand(), TAG, "NAND nicht erkannt");
    // NOT_FINISHED: einzelne Blöcke ließen sich nicht löschen. Die sortiert der Treiber beim Schreiben aus.
    const esp_err_t e = spi_nand_erase_chip(s_nand);
    return e == ESP_ERR_NOT_FINISHED ? ESP_OK : e;
}

// 2 statt rund 10 µA; hört danach nur noch auf das Wecken.
void storage_prepare_sleep(void)
{
    storage_lock(); // für immer: Danach darf niemand mehr zugreifen
    if (s_spi)
        nand_command(0xb9);
}
#endif

static esp_err_t mount(void)
{
    bsc_device_t d;
    s_ready = false;
    memset(&g_store, 0, sizeof g_store);
    g_store.open = -1;
    ESP_RETURN_ON_ERROR(open_device(&d), TAG, "öffnen");
    ESP_RETURN_ON_FALSE(bsc_store_mount(&g_store, d) == BSC_STORE_OK, ESP_FAIL, TAG, "Verzeichnis");
    unsigned n = 0;
    for (const bsc_session_t *e = bsc_store_next(&g_store, 0); e; e = bsc_store_next(&g_store, e->id), n++)
        ESP_LOGI(TAG, "Ritt %lu: %lu Seiten, %lu s%s", (unsigned long)e->id, (unsigned long)e->page_count,
                 (unsigned long)e->duration_s, e->flags & BSC_SESSION_RECOVERED ? ", nach Stromausfall gerettet" : "");
    ESP_LOGI(TAG, "%u Ritte, %lu von %lu Seiten frei", n, (unsigned long)bsc_store_writable(&g_store), (unsigned long)g_store.ring);
    s_ready = true;
    return ESP_OK;
}

esp_err_t storage_init(void)
{
    s_lock = xSemaphoreCreateMutex();
    return mount();
}

esp_err_t storage_format(void)
{
    storage_lock();
    s_ready = false;
    ESP_LOGW(TAG, "Speicher wird gelöscht");
    esp_err_t e = erase_device();
    if (e == ESP_OK)
        e = mount();
    storage_unlock();
    fault_set(FAULT_STORAGE, e != ESP_OK);
    return e;
}
