# Firmware

ESP32-S3, ESP-IDF 5.5. Alle Fremdteile liegen unter `components/`, der Bau lädt
nichts nach (`IDF_COMPONENT_MANAGER=0`).

| | |
|---|---|
| Kern am PC prüfen | `make -C test` |
| ganzen Ablauf im Emulator | `./simulation.sh` |
| für die Platine bauen | `idf.py -B build -D SDKCONFIG=build/sdkconfig build` |
| fürs Entwicklungsboard | siehe [docs/ENTWICKLUNGSBOARD.md](../docs/ENTWICKLUNGSBOARD.md) |
| aufspielen | `idf.py -B build -p PORT flash monitor` |

Ohne eigene Platine läuft die Simulation auch auf jedem ESP32-S3-Entwicklungsboard
mit 8 MB Flash. Für Bluetooth dort `CONFIG_BSC_BLE=y` und `CONFIG_BT_ENABLED=y`
setzen; koppeln geht dann erst, wenn `power_usb()` in der Simulation `true` liefert.

## Aufbau

- `components/bsc_core`: Format, Speicherverwaltung, Sensordaten, GPS-Protokoll,
  Start/Stopp. Reines C ohne Hardware, deshalb am PC prüfbar.
- `main`: Anbindung an Sensor, GPS, Flash, Akku und Bluetooth. Pins in `board.h`.
- `components/lsm6dsv80x` (ST, BSD-3), `spi_nand_flash` und `dhara` (Espressif,
  Apache-2.0 / ISC): übernommen, Lizenzen liegen dabei. Einzige Änderung: `dhara` als Abhängigkeit
  in `spi_nand_flash/CMakeLists.txt`.

## Verhalten

- Beginnt von selbst nach etwa 14 Sekunden Bewegung, endet nach 5 Minuten Stehen,
  per App, am USB, bei leerem Akku oder vollem Speicher. Die ersten Sekunden
  fehlen also im Ritt.
- Schläft nach 5 Minuten Ruhe; Bewegung oder USB weckt.

## Noch offen

- **Nichts davon lief bisher auf echter Hardware.** Sensor-, GPS-, Flash-, Akku-,
  Schlaf- und Bluetooth-Teil sind übersetzt, aber ungetestet.
- Schwellen für Bewegung und Aufwachen sind Annahmen, am Pferd einstellen.
- Aktualisierung über Funk: Plätze im Flash sind vorgesehen, der Ablauf fehlt.
- Schnelle Übertragung per WLAN fehlt.
- Stromverbrauch messen; der Leichtschlaf zwischen den Proben ist noch aus.
