# Bascule – Plan

Der Name: „Bascule“ heißt im Springsport die Rückenwölbung des Pferdes über
dem Hindernis.

Stand: 2026-12-28 · Status: Gehäuse entworfen, Schaltung noch nicht
gezeichnet, nichts bestellt, gedruckt oder am Pferd geprüft.

**Ziel:** eigener Sensor am Sattelgurt und eigene App (iPhone, iPad,
Android-Handy und -Tablet) für die eigenen Pferde. Funktionsumfang wie Alogo
Move Pro. Kein Verkauf, kein Teil einer anderen App, keine gekauften
Fremdsensoren.

**Vorgabe:** so klein und leicht wie möglich, keine beweglichen Teile. Also
keine Speicherkarte, kein Akkuhalter, keine Taster, keine Klappe.

Mit „Annahme“ Markiertes ist geschätzt, nicht angeboten oder gemessen.

## 1. Ablauf

| Schritt | Ergebnis | Weiter, wenn |
|---|---|---|
| **1 Gehäuse probedrucken** | Schale und Boden aus §4 | Größe am Gurt passt |
| **2 Firmware am Schreibtisch** | Aufnahme, Bluetooth, App-Verbindung auf einem Entwicklungsboard (§3) | 2 h Aufnahme ohne Lücke |
| **3 Eigene Platine** | Schaltplan, Layout, Gegenlesen, 5 Stück bestückt bestellt | Geräte laufen |
| **4 Am Pferd** | echte Ritte, GPS am Gurt geprüft | Zielwerte aus §6 erreicht |

## 2. Kosten (Annahmen)

| Posten | ca. |
|---|---|
| Entwicklungsboard und GPS-Modul | 40–60 € |
| Eigene Platine, 5 Geräte je Runde | 750–1.250 € |
| Gegenlesen des Entwurfs durch Fachperson | 300–1.000 € |
| Apple-Entwicklerkonto (iPhone/iPad) | 99 $ im Jahr |

## 3. Die Elektronik: ESP32-S3 direkt auf eigener Platine

| Aufgabe | Bauteil | Warum |
|---|---|---|
| Rechner, Funk | ESP32-S3-MINI-1, 15,4 × 20,5 × 2,4 mm | Bluetooth und WLAN, Antenne eingebaut |
| Bewegung | LSM6DSV80X (±16 g und ±80 g) | Landungen sprengen den Messbereich nicht; Ersatz LSM6DSV16X |
| GPS | u-blox SAM-M10Q, 15,5 × 15,5 × 6,3 mm | Antenne eingebaut, unter 38 mW |
| Speicher | W25N04KV, 512 MB, **aufgelötet** | ersetzt die Speicherkarte |
| Luftdruck | kleiner Sensor, Typ offen | braucht einen Druckausgleich, siehe unten |
| Strom | LiPo 502535, ca. 400 mAh, **angelötet**, mit Schutzschaltung | 7 g |
| Laden | wasserdichte USB-C-Buchse (IP67), keine Klappe | einzige Öffnung |
| Bedienung | Bewegung und App; LED scheint durch die Wand | kein Taster |

- **Speicher:** 23–40 MB/h, 512 MB reichen für rund 12 Stunden. Danach
  überträgt die App die Ritte und gibt den Platz frei.
- **Laufzeit:** 400 mAh bei angenommenen 150 mW ≈ **8 h**. Dafür bleibt der
  Funk beim Reiten aus und der Rechner schläft zwischen den Messblöcken.
- **Lieferzeit:** Mouser nannte für den LSM6DSV80X
  [24 Wochen ab Werk](https://www.mouser.in/en/c/?marcom=107557425).

### Zum Entwickeln vorab

M5Stack Capsule (ESP32-S3 mit Bewegungssensor und Akku, 40 × 24 × 16 mm,
18,6 g) plus M5 GPS Unit v1.1. Damit entstehen Firmware und App, bevor die
Platine da ist. Ihr Kartenschacht bleibt leer. Sensor- und GPS-Treiber werden
später auf die eigenen Bauteile umgestellt.

Ausgeschieden: T-Beam Supreme (114 × 33 × 28 mm, Speicherkarte, Akku im
Federhalter).

## 4. Das Gehäuse

Dateien in [`gehaeuse/`](gehaeuse): 3MF und STL zum Drucken, STEP zum
Weiterbearbeiten, Quelle in `gehaeuse/quelle/`.

| | Bascule (Entwurf) | Alogo Move Pro |
|---|---|---|
| Maße | **65 × 35 × 14,4 mm** | 115 × 58 × 26 mm |
| Gewicht | **ca. 37 g** (berechnet) | 127 g |

Aufteilung: Druckteile 17 g, Akku 7 g, GPS 5,6 g, Platine 3,2 g, übrige Teile
rund 3,5 g.

- **Aufbau:** Schale außen, Bodenplatte zum Pferd, vier Schrauben 2 × 6 mm.
  Dazwischen eine Fuge für neutral vernetzendes Silikon als Dichtung.
- **Befestigung:** Klettband bis 22 mm Breite in der Rinne, außen am Gurt, nie
  zwischen Gurt und Pferd. Das Band bleibt neben der GPS-Antenne.
- **Druck:** PETG oder PA12, 4 Wände, 100 % Füllung. Schale mit der Außenseite
  aufs Bett, Boden flach; beide ohne Stützen.
- **Belastung (Rechnung):** 150 N von außen auf den Akkubereich, 40 °C, kurz:
  geschätzt 2,4-fache Reserve bei Ziel 2, Durchbiegung 0,4 mm bei 0,7 mm Luft
  zum Akku. Huftritt, Sturz und Dauerlast sind nicht gerechnet.

### Offen, bevor bestellt wird

- [ ] USB-C-Buchse: Höhe und Dichtung am Datenblatt prüfen (z. B.
      [GCT USB4730](https://www.digikey.com/en/products/detail/gct/USB4730-GF-A/21838841)); der Ausschnitt ist ein Platzhalter
- [ ] Akku: genaue Maße und Gewicht des gekauften Modells; Anbieter weichen ab
- [ ] Druckausgleich für den Luftdrucksensor (Membran) oder Sensor weglassen
- [ ] Empfang von GPS und Bluetooth am Gurt
- [ ] Dichtheit: gedruckte Schale kann durchlässig sein, vorher tauchen
- [ ] Schaltung, Laden und Akku von einer Fachperson prüfen lassen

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
