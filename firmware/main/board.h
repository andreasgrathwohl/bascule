// Pinbelegung der Platine, gleich mit platine/quelle/design.py.
// Frei gelassen: 0, 3, 45, 46 (Startverhalten) und 19, 20 (USB).
#pragma once
#include "sdkconfig.h"

// Bewegungssensor LSM6DSV16X oder LSM6DSV80X, eigener Bus: Der Flash darf ihn nie ausbremsen.
#define PIN_IMU_SCK 12
#define PIN_IMU_MOSI 11
#define PIN_IMU_MISO 13
#define PIN_IMU_CS 10
#define PIN_IMU_INT1 7 // unter 22, damit er aus dem Tiefschlaf wecken kann

#if CONFIG_BSC_DEVBOARD
// DevKitC-1: 33 und 34 fehlen an den Leisten, 35 bis 37 belegt dort das PSRAM.
#define PIN_NAND_SCK 39
#define PIN_NAND_MOSI 40
#define PIN_NAND_MISO 41
#define PIN_NAND_CS 42
#define PIN_NAND_WP 1
#define PIN_NAND_HOLD 2
#else
// Speicher W25N04KV
#define PIN_NAND_SCK 36
#define PIN_NAND_MOSI 35
#define PIN_NAND_MISO 37
#define PIN_NAND_CS 34
#define PIN_NAND_WP 33
#define PIN_NAND_HOLD 38
// Laderegler BQ25185, nur auf der Platine: Beim Entwicklungsboard liegt auf 1 der Speicher.
#define PIN_CHARGE_OFF 9       // high = Laden gesperrt, 100k nach GND
#define PIN_BATTERY_TEMP 1     // ADC1, Fühleranschluss TS über 10k. Nie treiben: länger low = Werksmodus
#endif

// GPS SAM-M10Q
#define PIN_GNSS_TX 17 // zum GPS
#define PIN_GNSS_RX 18
#define PIN_GNSS_PPS 8
#define PIN_GNSS_EN 21 // Lastschalter, high = an

// Strom und Anzeige
#define PIN_BATTERY 4  // ADC1, Teiler 1:2
#define PIN_USB_SENSE 5 // high = USB steckt, weckt aus dem Tiefschlaf
#if CONFIG_BSC_DEVBOARD
#define USB_SENSE_PULLDOWN 1
#else
#define USB_SENSE_PULLDOWN 0 // Teiler 10k/15k auf der Platine zieht selbst nach unten; mehr Last senkt den Pegel zu weit
#endif
#define PIN_CHARGE_OFF 9
#define PIN_BATTERY_TEMP 1
#define PIN_LED 6
