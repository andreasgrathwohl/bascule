// Macht aus den FIFO-Wörtern des LSM6DSV80X lückenlos nummerierte Proben.
// Fehlt etwas, sagt der Zeittakt des Sensors, wie viel, und die Nummer springt.
// So verschiebt eine Lücke nie den Takt des ganzen Ritts.
#pragma once
#include "bsc_format.h"

#define BSC_HG_CONTEXT 24u          // 50 ms bei 480 Hz vor und nach dem Stoß
#define BSC_HG_TRIGGER_LSB 28690    // 14 g bei ±16 g Messbereich
#define BSC_IMU_BLOCK 48u

typedef struct {
    // Eine vollständige Probe. high_g ist NULL, wenn dieser Kanal fehlte.
    void (*sample)(void *ctx, uint32_t index, const bsc_imu_sample_t *s, const int16_t *high_g);
    void (*lost)(void *ctx, uint32_t first_index, uint32_t count);
    void *ctx;
    float ticks_per_sample;

    uint32_t next_index;
    uint32_t last_ts_index, last_ts_ticks;
    bool have_ts;

    uint8_t slot_cnt, have;
    bool slot_open;
    bsc_imu_sample_t cur;
    int16_t cur_hg[3];
    uint32_t cur_ticks;
} bsc_fifo_t;

void bsc_fifo_init(bsc_fifo_t *f, float ticks_per_sample);
// tag = Sensorkennung aus dem FIFO, cnt = 2-Bit-Zähler, data = 6 Byte
void bsc_fifo_word(bsc_fifo_t *f, uint8_t tag, uint8_t cnt, const uint8_t data[6]);
void bsc_fifo_flush(bsc_fifo_t *f);
// Sensor neu gestartet: missing Proben fehlen, gezählt nach der Uhr des Rechners.
void bsc_fifo_restart(bsc_fifo_t *f, uint32_t missing);

// Packt Proben in Einträge und schneidet Stöße über 14 g aus dem ±80-g-Kanal.
typedef struct {
    bsc_writer_t *out;
    bsc_imu_sample_t block[BSC_IMU_BLOCK];
    uint32_t block_first;
    uint16_t block_n;
    int16_t ring[BSC_HG_CONTEXT][3];
    uint32_t ring_index[BSC_HG_CONTEXT];
    uint32_t ring_n;
    int16_t hg[BSC_IMU_BLOCK * 2][3];
    uint32_t hg_first;
    uint16_t hg_n;
    uint16_t hg_tail;
} bsc_packer_t;

void bsc_packer_init(bsc_packer_t *p, bsc_writer_t *out);
void bsc_packer_sample(bsc_packer_t *p, uint32_t index, const bsc_imu_sample_t *s, const int16_t *hg, uint64_t now_us);
void bsc_packer_flush(bsc_packer_t *p, uint64_t now_us);
