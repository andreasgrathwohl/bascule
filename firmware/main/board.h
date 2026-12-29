// Pinbelegung der Platine. Vorschlag für den Schaltplan, dort endgültig.
// Frei gelassen: 0, 3, 45, 46 (Startverhalten) und 19, 20 (USB).
#pragma once

// Bewegungssensor LSM6DSV80X, eigener Bus: Der Flash darf ihn nie ausbremsen.
#define PIN_IMU_SCK 12
#define PIN_IMU_MOSI 11
#define PIN_IMU_MISO 13
#define PIN_IMU_CS 10
#define PIN_IMU_INT1 7 // unter 22, damit er aus dem Tiefschlaf wecken kann

// Speicher W25N04KV
#define PIN_NAND_SCK 36
#define PIN_NAND_MOSI 35
#define PIN_NAND_MISO 37
#define PIN_NAND_CS 34
#define PIN_NAND_WP 33
#define PIN_NAND_HOLD 38

// GPS SAM-M10Q
#define PIN_GNSS_TX 17 // zum GPS
#define PIN_GNSS_RX 18
#define PIN_GNSS_PPS 8
#define PIN_GNSS_EN 21 // Lastschalter, high = an

// Strom und Anzeige
#define PIN_BATTERY 4  // ADC1, Teiler 1:2
#define PIN_USB_SENSE 5 // high = USB steckt, weckt aus dem Tiefschlaf
#define PIN_LED 6
