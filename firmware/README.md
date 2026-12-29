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
  Start/Stopp, Ladeschutz. Reines C ohne Hardware, deshalb am PC prüfbar.
- `main`: Anbindung an Sensor, GPS, Flash, Akku und Bluetooth. Pins in `board.h`.
- `components/lsm6dsv80x` (ST, BSD-3), `spi_nand_flash` und `dhara` (Espressif,
  Apache-2.0 / ISC): übernommen, Lizenzen liegen dabei. Zwei Änderungen: `dhara` als Abhängigkeit
  in `spi_nand_flash/CMakeLists.txt`, und in `dhara/dhara/dhara/map.c` hält eine unlesbare
  Seite das Aufräumen nicht mehr für immer auf (`dhara/CHANGELOG.md`, geprüft mit
  `test/test_dhara.c`). Beim Aktualisieren wieder einbauen.

## Verhalten

- Beginnt von selbst nach etwa 14 Sekunden Bewegung, endet nach 5 Minuten Stehen,
  per App, am USB, bei leerem Akku oder vollem Speicher. Die ersten Sekunden
  fehlen also im Ritt.
- Schläft nach 5 Minuten Ruhe; Bewegung oder USB weckt. Nach dem Wecken durch Bewegung
  bleiben Funk und GPS aus, bis in 15 Sekunden mindestens 5 mit Bewegung waren; sonst
  schläft er wieder. Der Ritt beginnt dadurch nicht später.
- GPS läuft nur, wenn eine Aufnahme möglich ist, mit GPS und Galileo: Mit allen vier
  Systemen schafft das Modul keine 10 Hz.
- Leerer Akku: unter 3,40 V Schluss, danach weckt nur das Ladekabel, bis 3,55 V erreicht sind.
- Fehlt oder stört ein Bauteil, startet das Gerät nicht neu: Die Leuchte blinkt jede
  zweite Sekunde und die App bekommt die Ursache im Zustand. Einen stummen oder
  verstellten Bewegungssensor setzt die Firmware neu auf; im Schlaf sieht sie dafür
  stündlich nach.
- Laden (nur Platine): über etwa 43 °C am Akku angehalten, unter 40 °C und frühestens
  nach einer Minute wieder frei. Unglaubwürdige Messwerte sperren nie; der Regler schützt
  selbst ab rund 60 °C. Jedes Wiedereinschalten startet dessen 6-Stunden-Wächter neu.
- Hängt eine der Aufgaben für Messen, Schreiben oder Funk mehr als 5 Sekunden, startet
  der Wächter das Gerät neu. Der Ritt bis dahin bleibt lesbar.

## Neue Firmware aufs geschlossene Gerät

**Über Funk geht es nicht.** Zwei Plätze im Flash sind vorgesehen, der Ablauf fehlt ganz.

Über das USB-Kabel geht es ohne Öffnen: D+ und D− führen zum USB-Anschluss des ESP32-S3,
dessen fest eingebauter Baustein das Gerät selbst in den Ladebetrieb schaltet
([Espressif](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32s3/api-guides/usb-serial-jtag-console.html)).
`idf.py -B build -p PORT flash` genügt. Grenzen:

- Im Tiefschlaf ist das Gerät am PC nicht zu sehen; das eingesteckte Kabel weckt es.
- Stürzt eine Firmware sofort nach dem Start ab, kann der Moment zu kurz sein. Einen
  Weg ohne laufenden USB-Baustein gibt es nur über BOOT und RESET auf der Platine.
- Deshalb darf die Firmware GPIO 19 und 20 nie anders belegen. Den Widerstand an D+
  schaltet sie nur unmittelbar vor dem Tiefschlaf ab.
- Auf echter Hardware noch nicht ausprobiert.

Eine Firmware auf dem zweiten Platz gilt erst als gut, wenn Speicher, Bewegungssensor
und Funk drei Sekunden laufen. Sonst nimmt der Bootloader beim nächsten Start die alte.
Das greift erst, wenn es Aktualisierungen über Funk gibt; per Kabel wird direkt ersetzt.

## Noch offen

- **Nichts davon lief bisher auf echter Hardware.** Sensor-, GPS-, Flash-, Akku-,
  Schlaf- und Bluetooth-Teil sind übersetzt, aber ungetestet.
- Schwellen für Bewegung und Aufwachen sind Annahmen, am Pferd einstellen.
- Aktualisierung über Funk, siehe oben.
- Eine unlesbare **Verwaltungsseite** des NAND-Treibers (jede sechzehnte)
  kann ihn weiterhin blockieren. Dann hilft nur „Speicher löschen“ (docs/FORMAT.md).
- Knopf für „Speicher löschen“ in der App.
- Der Sekundenpuls des GPS wird aufgezeichnet, aber nicht ausgewertet.
- Schwelle für warmen Akku mit einem Thermometer am echten Fühler nachmessen.
- Schnelle Übertragung per WLAN fehlt.
- Stromverbrauch messen; der Leichtschlaf zwischen den Proben ist noch aus.
