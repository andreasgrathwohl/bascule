# Bascule – Plan

Der Name: „Bascule“ heißt im Springsport die Rückenwölbung des Pferdes über
dem Hindernis.

Stand: 2026-12-28 · Status: Plan, noch nichts gezeichnet oder bestellt.

**Ziel:** eigener Sensor am Sattelgurt und eigene App (iPhone, iPad,
Android-Handy und -Tablet) für die eigenen Pferde. Funktionsumfang wie Alogo
Move Pro. Eigene Konstruktion, zuerst auf einem fertig bestückten ESP32-Board.
Kein Verkauf, kein Teil einer anderen App, keine gekauften Fremdsensoren.

Mit „Annahme“ Markiertes ist geschätzt, nicht angeboten oder gemessen.

## 1. Ablauf

| Schritt | Ergebnis | Weiter, wenn |
|---|---|---|
| **1 Prototyp auf ESP32** | 2 Geräte: fertiges Board, Akku, Speicherkarte, eigenes Gehäuse, eigene Firmware | 2 h Aufnahme ohne Lücke |
| **2 Am Pferd** | offene Fragen beantwortet (§3), echte Ritte gesammelt | GPS-Frage entschieden |
| **3 Auswertung** | Gangart, Takt, Galoppsprung, Sprünge geprüft | Zielwerte aus §6 erreicht |
| **4 Eigene Platine** (nur bei Bedarf) | kleiner, leichter, dichter; montiert bestellt (§4) | – |

Reicht der Prototyp im Alltag, entfällt Schritt 4. App und Auswertung bleiben
in beiden Fällen gleich. Ein Gerät genügt für mehrere Pferde, solange nicht
gleichzeitig geritten wird; das zweite dient dem Vergleich und als Ersatz.

## 2. Kosten (Board belegt, Rest Annahme)

| Posten | ca. |
|---|---|
| Je Prototyp: Board 45–60 $, Akku, Speicherkarte, Gehäusedruck | 80–120 € |
| Zwei Prototypen | 160–240 € |
| Apple-Entwicklerkonto (iPhone/iPad) | 99 $ im Jahr |
| Später, nur bei Bedarf: eigene Platine, 5 Geräte je Runde | 750–1.250 € |
| dazu Gegenlesen des Entwurfs durch Fachperson | 300–1.000 € |

## 3. Der Prototyp

### Board: LILYGO T-Beam Supreme, Variante **u-blox MAX-M10S**, 868 MHz

[Produkt](https://lilygo.cc/products/t-beam-supreme) ·
[Pinbelegung](https://github.com/Xinyuan-LilyGO/LilyGo-LoRa-Series/blob/master/docs/en/t_beam_supreme/t_beam_supreme_hw.md)

| Gebraucht | Auf dem Board |
|---|---|
| Prozessor, Bluetooth, WLAN | ESP32-S3, 8 MB Flash, 8 MB PSRAM |
| Bewegung | QMI8658: ±16 g, Drehrate, bis ca. 900 Hz |
| GPS | u-blox MAX-M10S, Sekundentakt an GPIO 6 |
| Luftdruck | BME280 |
| Speicher | microSD |
| Strom | Halter für 18650-Akku, Laden über USB-C (AXP2101) |
| Anzeige, Knöpfe | 1,3-Zoll-OLED, drei Knöpfe |

Maße 114 × 33 × 28 mm ohne Gehäuse (Alogo fertig: 115 × 58 × 26 mm). Der
LoRa-Funk wird nicht gebraucht und bleibt aus.

### Einkaufsliste

- [ ] 2 × T-Beam Supreme, **u-blox**, nicht L76K
- [ ] 2 × 18650 Li-Ion, Markenzelle ca. 3000 mAh; Länge und Bauform mit dem Halter abgleichen
- [ ] 2 × microSD 32 GB, „High Endurance“
- [ ] Gehäusedruck PA12 oder PETG, Dichtschnur, Schrauben (Datei folgt)
- [ ] Neoprentasche oder Schlaufe für den Gurt

Nichts bestellen, bevor klar ist, ob das Display beim gewählten Angebot schon
angelötet ist; sonst ist Löten nötig.

### Warum nicht ein anderes Board

| Board | Grund dagegen |
|---|---|
| Wio Tracker L1, T1000-E, T-Echo | kleiner und sparsam, aber Bewegungssensor nicht bestätigt |
| ESP32 + einzelne Module | billiger, aber Löten und Kabel, die sich am Pferd lösen |

### Schwachstellen und was wir dagegen tun

| Risiko | Maßnahme |
|---|---|
| Speicherkarte und Bewegungssensor teilen sich eine SPI-Leitung; langsame Karte = Lücken | FIFO des Sensors, Puffer im PSRAM, Lückenzähler in jeder Datei; erster Test: 2 h Dauerlauf |
| Akkuhalter federt, Kontakt bricht bei der Landung ab | Zelle im Gehäuse verspannen, Aufnahme in kurzen Blöcken sichern |
| Board nicht wasserdicht | eigenes Gehäuse mit Dichtung |
| ±16 g könnte beim Landen nicht reichen | in Schritt 2 prüfen; Ersatz wäre LSM6DSV80X (±80 g) |
| Flachdrücken unter Druck, 18650 am Pferd | Tasche außen am Gurt, nie zwischen Gurt und Pferd; Gehäuse mit Reserve |

### Rechnung

- 450 Hz × 6 Kanäle × 2 Byte + GPS ≈ 6,4 kB/s ≈ **23 MB/h**
- 32 GB reichen für über 1.000 Stunden
- Laufzeit mit 3000 mAh bei angenommenen 400 mW ≈ **23 h**
- Übertragung: Kurzfassung per Bluetooth, Rohdaten per WLAN oder USB

### Was der Prototyp klärt

| Frage | Wie |
|---|---|
| Reicht GPS unter dem Pferdebauch? | ein Gerät am Gurt, eines am Widerrist, dazu das Handy in der Tasche |
| Reichen ±16 g beim Landen? | Anschläge des Messbereichs zählen |
| Hält das Gehäuse? | Schweiß, Matsch, Abspritzen, Sturz |

## 4. Später: eigene Platine, montiert bestellt

Nur wenn der Prototyp zu groß, zu ungenau oder zu empfindlich ist.

- Aufbau wie der Prototyp, geschrumpft: ESP32-S3-Modul (Firmware bleibt) oder
  nRF52840/nRF5340 (sparsamer, Funkteil neu), NEO-M9N, LSM6DSV80X, flacher Akku.
- Ein Auftrag für alles („Box Build“). PCBWay bietet
  [Montage, Programmierung und Funktionstest](https://www.pcbway.com/pcb_prototype/PCB_assembly_Capabilities.html);
  ob auch bei 5 Stück, zeigt die Anfrage.
- Bestellpaket: Gerber, Stückliste, Bestückungsdaten, Gehäuse als STEP,
  Montageanleitung, Firmware, Prüfanweisung.
- Lieferzeit prüfen: Mouser nannte für den LSM6DSV80X
  [24 Wochen ab Werk](https://www.mouser.in/en/c/?marcom=107557425).

## 5. Die App

- **Eigenständig**, ein Code für iPhone, iPad und Android (React + Capacitor,
  Bluetooth über
  [bluetooth-le](https://github.com/capacitor-community/bluetooth-le)).
- **Ohne Server und Konto:** Pferde, Ritte und Auswertung liegen auf dem Gerät.
  Austausch zwischen Handy und Tablet per Datei; automatischer Abgleich ist
  später möglich.
- **Installation:** Android direkt als Datei. Für iPhone/iPad braucht es das
  Entwicklerkonto und einen Mac oder Cloud-Dienst zum Bauen.

| Seite | Inhalt |
|---|---|
| Pferde | eigene Pferde, letzter Ritt, Verlauf |
| Ritt | Gangarten auf der Zeitachse, Kernwerte, Vergleich zum üblichen Wert des Pferdes |
| Sprünge | Liste, 3D-Bahn, zwei Sprünge übereinander |
| Karte | Spur nach Gangart oder Tempo |
| Vergleich (Tablet) | zwei Ritte, Kurven, Video daneben, Export CSV/PDF |
| Live (Tablet am Platz) | Gangart, Takt, letzter Sprung; Reichweite erst testen |
| Sensor | koppeln, Akku, Speicher, Update |

### Messwerte in Reihenfolge

1. Gangart, Takt, Zeit je Hand, Strecke, Tempo, Länge des Galoppsprungs
2. Höhe des Galoppsprungs, Belastung in g, Regelmäßigkeit, Symmetrie im Trab,
   Neigung, Sprünge erkennen und zählen
3. Sprunghöhe, -weite, Absprungwinkel, 3D-Bahn, Galoppsprünge zwischen
   Hindernissen, Veränderung über Wochen

Grenzen: „Sprunghöhe“ ist der Weg des Sensors, nicht die Hindernishöhe. Ein
Sensor am Rumpf zeigt nicht, welches Bein betroffen ist, und ersetzt keinen
Tierarzt. In der Halle sind Tempo und Länge nur geschätzt.

## 6. Prüfen, ob die Zahlen stimmen

| Wert | Vergleich | Ziel |
|---|---|---|
| Gangart | Video | ≥ 95 % der Zeit |
| Takt | Zeitlupe | ± 2 % |
| Länge des Galoppsprungs | abgezogener Platz, Hufspuren mit Maßband | ≤ 10 % draußen |
| Sprung erkannt | Video | ≥ 98 % |
| Sprunghöhe, -weite | Zeitlupe von der Seite mit Messlatte | ≤ 10 % |

Zum Vergleich Alogo in der [Studie](https://pmc.ncbi.nlm.nih.gov/articles/PMC10181332/):
10,5–20,7 % bei Galoppsprüngen, 5,5–29,2 % bei Sprüngen.

## 7. Eigenständig bleiben

Eigener Name, eigenes Gehäuse, eigene Texte und Formeln; keine Alogo-Software
oder -Daten übernehmen. Patente: In zwei Websuchen nichts gefunden, das ist
keine Freigabe. Vor einer Weitergabe oder einem Verkauf prüfen lassen.
