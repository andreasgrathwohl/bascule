# Aufzeichnung und Bluetooth, Fassung 1

Verbindlich ist der Code: `firmware/components/bsc_core/include/bsc_format.h`.
Gelesen wird in App und Werkzeugen mit `auswertung/src/recording.ts`.
Alle Zahlen little-endian.

## Seiten

Ein Ritt ist eine Folge von Seiten zu 2048 Byte: 32 Byte Kopf, bis zu 2016 Byte
Einträge. Jede Seite trägt Rittnummer, laufende Nummer und CRC-32. Damit merkt
die App fehlende und kaputte Seiten und fordert genau diese nach.

| Versatz | Typ | Inhalt |
|---|---|---|
| 0 | u32 | `BSCP` |
| 4 | u8 | Fassung = 1 |
| 6 | u16 | belegte Nutzbytes |
| 8 | u32 | Ritt |
| 12 | u32 | Seite, ab 0 lückenlos |
| 16 | u64 | Gerätezeit in µs |
| 28 | u32 | CRC-32 über Kopf (CRC = 0) und belegte Nutzbytes |

## Einträge

Kopf: Art u8, reserviert u8, Länge u16. Nie über eine Seitengrenze. Unbekannte
Arten überspringt der Leser.

| Art | Inhalt | Takt |
|---|---|---|
| 1 Grunddaten | Messstelle, Sportart, Rate, Umrechnung, Gerätekennung, Firmware | einmal |
| 2 Bewegung | erste Probennummer, Anzahl, je 3× Beschleunigung ±16 g und 3× Drehrate ±2000 °/s | 480 Hz |
| 3 Stoß | dasselbe aus dem ±80-g-Kanal, nur 50 ms vor und nach Werten über 14 g | bei Bedarf |
| 4 Uhr | Probennummer, Sensortakt, Gerätezeit zum selben Moment | 1 Hz |
| 5 GPS | Ort, Höhe, Geschwindigkeit, Genauigkeiten, GPS-Zeit, Sekundenpuls | 10 Hz |
| 6 Strom | Akkuspannung, Temperatur | alle 30 s |
| 7 Ereignis | fehlende Proben, verworfene Seiten, Ende mit Grund, Markierung, Neustart des Bewegungssensors, beim iPhone auch App im Hintergrund (7) und wieder offen (8) | bei Bedarf |
| 8 Handyzeit | Gerätezeit und Uhrzeit | am Beginn des Ritts und bei Verbindung |

**Lücken:** Proben sind durchnummeriert. Fehlt etwas, errechnet die Firmware aus
dem Zeittakt des Sensors die Anzahl und überspringt die Nummern. Wo genau in den
letzten acht Proben (17 ms) die Lücke begann, ist nicht bekannt; danach stimmt
die Zeit wieder. Verliert der Bewegungssensor seine Einstellung, startet ihn die
Firmware neu (Ereignis 6). Diese Lücke misst die Uhr des Rechners, auf einige
Hundertstelsekunden genau.

**Zeittakt:** Ein Schritt dauert 1/46080 s (21,70 µs), bei 480 Hz genau 96 Schritte je
Probe. Die 21,75 µs im Datenblatt sind gerundet. Maßgeblich ist der Wert in den
Grunddaten.

**Uhrzeit:** Die App stellt die Uhr des Sensors bei jeder Verbindung, das GPS bei mehr
als 2 s Abweichung. Sie läuft im Schlaf weiter, dort aber ungenau (Minuten je Tag
möglich) und geht mit leerem Akku verloren. Jeder Ritt beginnt mit diesem Stand als
Art 8, sofern die Uhr gestellt war. GPS-Zeit hat Vorrang.

**Sportart** ist nur ein Etikett. Aufgezeichnet wird in jedem Modus alles, also
lässt sich die Sportart nach dem Ritt ändern und jede Auswertung neu rechnen.

**Handy statt Sensor:** Das iPhone schreibt dieselben Seiten selbst (`app/ios/App/App/RideWriter.swift`):
Messstelle 16 = am Sattel, 17 = am Reiter, 240 Hz (aus 100 Hz gerade dazwischen gerechnet), GPS mit
1 Hz, Rittnummer = Beginn in Sekunden seit 1970. Steigen und Sinken stammt aus der Höhe.

**Mehrere Sensoren:** Die Messstelle (Gurt, Röhrbein hinten links/rechts, Kruppe,
vorn) steht in den Grunddaten. **Der Abgleich der Uhren ist noch nicht gebaut.** Die
Aufzeichnung enthält dafür GPS-Zeit, Sekundenpuls und Handyzeit; die Auswertung nutzt
den Sekundenpuls bisher nicht und legt GPS-Punkte nach ihrer Ankunft auf die Zeitachse.

Menge: im simulierten Ritt 7,3 KB/s, also rund 26 MB je Stunde. 512 MB reichen
für etwa 19 Stunden Aufnahme.

## Speicher

128 Verzeichnisseiten, dahinter ein Ring aus Datenseiten. Überschrieben wird nur,
was die App vollständig geprüft und bestätigt hat, der älteste Ritt zuerst. Ist
alles voll und unbestätigt, endet die Aufnahme, statt Altes zu löschen. Nach
einem Stromausfall findet der Start das Ende des angefangenen Ritts selbst. Der
NAND-Treiber sichert seine Zuordnung in Gruppen; die letzten Sekunden vor dem
Ausfall können deshalb fehlen.

**Unlesbare Seiten** kosten nur sich selbst. Im Verzeichnis wird die Seite neu
geschrieben und der Eintrag aus der ersten Seite seines Ritts wiederhergestellt (dann
ohne Dauer und Bestätigung; ist auch diese Seite unlesbar, fehlt der Ritt, sein Platz
bleibt bis zum Freigeben des vorigen belegt). In den Daten bleibt eine gemeldete Lücke. Rittnummern werden nie neu
vergeben, auch nach dem Löschen nicht: Die höchste steht im internen Flash.

## Bluetooth

Dienst `b15c0001-a257-4d3e-8f6c-912b5e0d7a41`, dazu `…0002` Befehle (schreiben und
benachrichtigen), `…0003` Daten, `…0004` Livebild. Alles nur verschlüsselt.
**Neue Handys koppeln nur in den ersten zwei Minuten nach dem Einstecken des
USB-Kabels.** Danach lehnt der Sensor ab, bevor Schlüssel entstehen; Kabel ab und wieder
dran öffnet das Fenster erneut. Gekoppelte Handys verbinden sich jederzeit.

Eine Verbindung ohne Verschlüsselung trennt der Sensor nach 10 Sekunden (während des
Koppelns nach 60), eine verschlüsselte ohne Anfrage nach 5 Minuten, außer am USB-Kabel
oder bei laufendem Livebild. Beides hielte ihn sonst wach, bis der Akku leer ist.

Befehl: Nummer u8, Kennung u8, Argumente. Antwort: Nummer | 0x80, Kennung,
Ergebnis (0 = gut, 1 = falsche Anfrage, 2 = unbekannt, 3 = nicht gefunden,
4 = beschäftigt, 5 = Lesefehler, 6 = geht nicht am USB-Kabel, 7 = Speicher voll,
8 = Bauteil gestört, 9 = Akku leer, 10 = nur am USB-Kabel), Daten.

| Nr. | Befehl | Argumente |
|---|---|---|
| 1 | Zustand | |
| 2 | Uhrzeit | u64 Millisekunden seit 1970 |
| 3 | Sportart ab jetzt | u8: 1 Dressur, 2 Springen, 3 Gelände |
| 4 | Messstelle | u8 |
| 5 | nächster Ritt | u32 letzte bekannte Nummer |
| 6 | lesen | u32 Ritt, u32 erste Seite, u32 Anzahl |
| 7 | bestätigen | u32 Ritt, u32 Seitenzahl |
| 8, 9 | Start, Stopp | |
| 10 | Livebild | u8 an/aus |
| 11 | Markierung | u32 frei wählbar |
| 12 | Lesen abbrechen | |
| 13 | Sportart eines Ritts | u32 Ritt, u8 |
| 14 | Speicher löschen | u32 `0x4d524f46` („FORM“) |

„Zustand“ nennt bei Byte 56 gestörte Bauteile (1 Speicher, 2 Bewegungssensor, 4 Funk) und
bei 57 das Tempo vom GPS als u16 in 0,1 m/min, `0xffff` = unbekannt. Ältere Firmware endet davor. „Start“ antwortet sofort mit dem Grund, wenn es nicht geht (6 bis 9). Wird der
vorige Ritt noch abgeschlossen, beginnt der neue danach von selbst.

**„Speicher löschen“ vernichtet alle Ritte, auch nicht übertragene.** Es ist der letzte
Ausweg, wenn der Speicher sich anders nicht mehr fängt. Nur verschlüsselt, nur am
USB-Kabel und nicht während einer Übertragung. Die Antwort kommt erst am Ende, je nach
Speicher nach bis zu einer Minute. In der App gibt es dafür noch keinen Knopf.

„Lesen“ antwortet zweimal: gleich mit dem Ergebnis, am Ende mit der nächsten
Seitennummer. Dazwischen kommen Stücke auf `…0003`: Seite u32, Versatz u16,
Daten. Bricht die Verbindung ab, liest die App ab der ersten fehlenden Seite weiter.
Ein Stück mit Versatz `0xffff` ohne Daten heißt: Diese Seite ist auf dem Sensor endgültig
unlesbar. Die App legt dafür einen Platzhalter ab (`FEHL`, bei 8 der Ritt, bei 12 die
Seite, sonst 0) und liest weiter; der Ritt gilt damit als vollständig übertragen.

Livebild: erste Probennummer u32, Schrittweite u8, Anzahl u8, dann bis zu sechs
Mittelwerte wie Art 2. 60 Hz. Es darf Pakete verlieren, die Aufnahme nicht.

## Sicherung der App

Eine Datei `Bascule-<Datum>-<Uhrzeit>.bascule`, nicht verschlüsselt:

1. `BASCULE1`
2. Dateien hintereinander: je Ritt die Seiten wie oben, danach die Auswertung (JSON)
3. Verzeichnis (JSON, UTF-8): `format` 1, `made`, `horses`, `rides`, `plans`, `trainings`, `entries` mit `ride`,
   `kind` (`raw` oder `analysis`), `at`, `size`, `crc`
4. Länge des Verzeichnisses u32, CRC-32 des Verzeichnisses u32, `BASCEND1`

Das Verzeichnis steht am Ende, damit die Datei am Stück geschrieben werden kann und eine
abgeschnittene sofort auffällt. Beim Einspielen prüft die App zusätzlich jede Seite. Ein
Ritt, der schon da ist, bleibt unverändert; gelöschte Ritte stehen nur als Merker darin.
