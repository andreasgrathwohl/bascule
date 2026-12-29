# Entwicklungsboard: Bestellliste und Verdrahtung

Damit entstehen die ersten echten Aufzeichnungen, bevor die eigene Platine da ist.
Es sind dieselben Bauteile wie auf der Platine: Sensor-, Speicher- und GPS-Teil der
Firmware laufen hier unverändert. Zum Reiten ist der Aufbau groß und nicht dicht.

## Bestellen

Preise aus Suchergebnissen vom 29.12.2026, ohne Versand. Bestand und Preis vor dem
Kauf im Shop prüfen.

| Teil | Bestellnummer | Wo gesehen | ca. |
|---|---|---|---|
| Rechner **ESP32-S3-DevKitC-1-N16R8** | `ESP32S3DK-C1N16R` | [Reichelt](https://www.reichelt.com/de/en/shop/product/esp32-s3-wroom-1-n16r8_development_board-444792) 17,49 € | 18 € |
| Bewegungssensor **STEVAL-MKI247A** (LSM6DSV80X) | `STEVAL-MKI247A` | [DigiKey](https://www.digikey.com/en/products/detail/stmicroelectronics/STEVAL-MKI247A/26419488) 17,38 $, [RS](https://uk.rs-online.com/web/p/microcontroller-development-tools/0358972) 12,79 £ | 15–21 € |
| Speicher **Flash 5 Click** (W25N01GV, 128 MB) | `MIKROE-3780` | [RS](https://uk.rs-online.com/web/p/memory-development-tools/1983803) 7,70 £ netto, [TME](https://www.tme.com/us/en-us/details/mikroe-3780/add-on-boards/mikroe/) 20,96 $ netto; DigiKey mit 45 $ meiden | 11–25 € |
| GPS **SparkFun SAM-M10Q** | `GPS-21834` | [exp-tech](https://exp-tech.de/products/sparkfun-gps-breakout-chip-antenna-sam-m10q-qwiic) 38,09 € netto (≈ 45 € brutto, 2 Stück), [RobotShop](https://eu.robotshop.com/products/sparkfun-gps-breakout-chip-antenna-sam-m10q-qwiic) 56,65 € | 45–60 € |
| Kleinteile: Stiftleisten 2,54 mm, Buchse-Buchse-Kabel 10 cm, Lochrasterplatine, USB-Datenkabel passend zum Board | | überall | 15 € |
| Zum Reiten: kleine Powerbank, die bei wenig Strom **nicht abschaltet**, und eine feste Dose | | | 20 € |

**Zusammen rund 125–160 €**, mehr als die 40–60 € aus dem ersten Plan: Der sah ein
fertiges Kleingerät mit anderem Sensor vor. Dafür hätten Sensor- und GPS-Teil der
Firmware neu geschrieben werden müssen, und es fehlt dort der ±80-g-Kanal.

**Das GPS kann warten.** Gangart, Hand, Takt und Bewegung brauchen es nicht. Ohne
GPS sind es rund 80–100 €; Tempo, Strecke und Sprungweite fehlen dann.

Ein Lötkolben ist nötig: Am GPS-Modul sind nur Lötaugen.

## Verdrahten

Alles mit 3,3 V. **Nie 5 V an die Module.** Erst verdrahten, dann USB einstecken.
Quellen: [ST](https://www.st.com/resource/en/data_brief/steval-mki247a.pdf),
[MikroE](https://download.mikroe.com/documents/add-on-boards/click/flash_5_click/flash-5-click-schematic-v100.pdf),
[SparkFun](https://github.com/sparkfun/SparkFun_u-blox_SAM-M10Q/blob/main/docs/hardware_overview.md),
[Espressif](https://github.com/espressif/esp-dev-kits/blob/master/docs/en/esp32-s3-devkitc-1/user_guide_v1.1.rst).

| DevKitC-1 | Bewegungssensor (Pin am 24er-Sockel) |
|---|---|
| 3V3 | 1 VDD **und** 2 VDDIO |
| G | 13 GND, dazu 4 SCX und 5 SDX |
| 12 | 20 SCL |
| 11 | 21 SDA |
| 13 | 22 SDO |
| 10 | 19 CS |
| 7 | 14 INT1 |

| DevKitC-1 | Flash 5 Click |
|---|---|
| 3V3 | +3.3V (nicht +5V) |
| G | GND |
| 39 | SCK |
| 40 | MOSI |
| 41 | MISO |
| 42 | CS |
| 1 | RST (führt hier auf WP) |
| 2 | PWM (führt hier auf HOLD) |

| DevKitC-1 | GPS |
|---|---|
| 3V3 | 3V3 |
| G | GND |
| 17 | RX des Moduls |
| 18 | TX des Moduls |
| 8 | PPS |

**Pin 5** meldet „USB steckt“. Eine Brücke von 5 nach 3V3 heißt: übertragen,
in den ersten zwei Minuten auch neu koppeln, keine Aufnahme. Brücke ab: Der Sensor nimmt auf.
Kabel zum Speicher kurz halten, höchstens 10 cm.

## Aufspielen

```
cd firmware
idf.py -B build-dev -D SDKCONFIG=build-dev/sdkconfig \
  -D "SDKCONFIG_DEFAULTS=sdkconfig.defaults;sdkconfig.devboard" build
idf.py -B build-dev -p PORT flash monitor
```

Das Kabel kommt in die Buchse „USB“, nicht „UART“. Im Tiefschlaf ist das Board am PC
nicht zu sehen: BOOT halten, RESET kurz drücken, dann aufspielen. Gebaut ist diese Fassung, auf
einem Board gelaufen noch nicht.

## Erste Prüfung, in dieser Reihenfolge

1. Der Monitor meldet weder „Bewegungssensor antwortet mit“ noch „NAND nicht erkannt“.
2. Brücke an Pin 5 stecken, in der App verbinden und koppeln.
3. Brücke ab, Aufbau zwei Minuten schütteln, liegen lassen, Brücke wieder dran, übertragen.
4. Zwei Stunden am Schreibtisch aufnehmen: Die App darf keine fehlenden Daten melden.
5. Erst dann ans Pferd, zuerst im Schritt an der Hand, jemand filmt mit.
   Dose außen am Gurt, nie zwischen Gurt und Pferd.
