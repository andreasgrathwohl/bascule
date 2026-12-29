# Bascule – Plan

Der Name: „Bascule“ heißt im Springsport die Rückenwölbung des Pferdes über
dem Hindernis.

Stand: 2026-12-29 · Status: Gehäuse entworfen, Firmware läuft in der
Simulation, App geplant und gestaltet. Schaltung noch nicht gezeichnet, nichts
bestellt, gedruckt oder am Pferd geprüft.

**Ziel:** eigener Sensor am Sattelgurt und eigene App (iPhone, iPad,
Android-Handy und -Tablet) für die eigenen Pferde. Funktionsumfang wie Alogo
Move Pro, für **Dressur, Springen und Gelände**. Kein Verkauf,
kein Teil einer anderen App, keine gekauften Fremdsensoren.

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
| Entwicklungsboard mit Modulen, davon GPS 45–60 € | 125–160 € |
| Eigene Platine, 5 Geräte je Runde | 750–1.250 € |
| Gegenlesen des Entwurfs durch Fachperson | 300–1.000 € |
| Apple-Entwicklerkonto (iPhone/iPad) | 99 $ im Jahr |

## 3. Die Elektronik: ESP32-S3 direkt auf eigener Platine

| Aufgabe | Bauteil | Warum |
|---|---|---|
| Rechner, Funk | ESP32-S3-MINI-1, 15,4 × 20,5 × 2,4 mm | Bluetooth und WLAN, Antenne eingebaut |
| Bewegung | LSM6DSV16X (±16 g); LSM6DSV80X (zusätzlich ±80 g) passt auf dieselben Pads | der 80X fehlt bei JLCPCB; Stöße über 16 g werden bis dahin abgeschnitten |
| GPS | u-blox SAM-M10Q, 15,5 × 15,5 × 6,3 mm | Antenne eingebaut, unter 38 mW |
| Speicher | W25N04KV, 512 MB, **aufgelötet** | ersetzt die Speicherkarte |
| Strom | LiPo 502535, ca. 400 mAh, **angelötet**, mit Schutzschaltung | 7 g |
| Laden | wasserdichte USB-C-Buchse (IPX7) mit Dichtring, keine Klappe | einzige Öffnung |
| Bedienung | Bewegung und App; LED scheint durch die Wand | kein Taster |

- **Speicher:** rund 26 MB/h (aus der Simulation), 512 MB reichen für rund
  19 Stunden. Danach
  überträgt die App die Ritte und gibt den Platz frei.
- **Laufzeit:** 400 mAh bei angenommenen 150 mW ≈ **8 h**. Dafür bleibt der
  Funk beim Reiten aus und der Rechner schläft zwischen den Messblöcken.
- **Lieferzeit:** Mouser nannte für den LSM6DSV80X
  [24 Wochen ab Werk](https://www.mouser.in/en/c/?marcom=107557425).

- **Kein Luftdrucksensor:** Er bräuchte eine Öffnung im Gehäuse. Die Höhe kommt aus Bewegung und GPS.

Schaltplan, Fertigungsdaten und Bestellanleitung: [platine/README.md](platine/README.md).

### Zum Entwickeln vorab

ESP32-S3-DevKitC-1 mit Einzelmodulen, die dieselben Bauteile tragen wie die Platine.
Bestellliste und Verdrahtung: [docs/ENTWICKLUNGSBOARD.md](docs/ENTWICKLUNGSBOARD.md).

Ausgeschieden: M5Stack Capsule (anderer Bewegungssensor, kein ±80-g-Kanal, speichert
nur auf Karte), T-Beam Supreme (114 × 33 × 28 mm, Speicherkarte, Akku im
Federhalter).

## 4. Das Gehäuse

Dateien in [`gehaeuse/`](gehaeuse): 3MF und STL zum Drucken, STEP zum
Weiterbearbeiten, Quelle in `gehaeuse/quelle/`.

| | Bascule (Entwurf) | Alogo Move Pro |
|---|---|---|
| Maße | **64,2 × 34,2 × 14,7 mm** | 115 × 58 × 26 mm |
| Gewicht | **ca. 32 g** mit PA12 (berechnet) | 127 g |

Aufteilung: Druckteile 12,7 g, Akku 7 g, GPS 5,6 g, Platine 3,2 g, übrige Teile rund 3,7 g. Die früheren
37 g galten für PETG; der alte Entwurf hätte in PA12 13,6 g statt 12,7 g gewogen. In PETG wären es jetzt 15,9 g.

- **Aufbau:** Der Boden zum Pferd trägt Platine, Akku und die Wand mit der USB-Öffnung. Die Schale kommt gerade von oben
  darüber, vier Schrauben 2 × 10 mm von unten. Der vorige Entwurf ließ sich nicht zusammenbauen, weil die USB-Buchse
  in die geschlossene Wand ragte. Schritt für Schritt: [gehaeuse/README.md](gehaeuse/README.md).
- **Dichtung:** Ring an der USB-Buchse, mit Keilen einstellbar gepresst; Silikon um Boden und USB-Wand. Nicht erprobt.
- **Befestigung:** Klettband bis 22 mm Breite in der 0,5 mm tiefen Rinne, außen am Gurt, nie
  zwischen Gurt und Pferd. Das Band bleibt neben der GPS-Antenne.
- **Druck:** PA12 im Pulverdruck, Wände 1,6 mm.
- **Belastung (Rechnung):** 150 N von außen auf die Gurtrinne, 40 °C, kurz: Die Decke senkt sich 0,49 mm bei 1,0 mm Luft
  zum Akku, der alte Entwurf 0,50 mm nach derselben Rechnung. Trifft dieselbe Kraft nur 1 cm²,
  sind es 0,86 mm; der alte Entwurf hätte den Akku berührt. Annahmen stehen in der Gehäuse-Anleitung. Huftritt, Sturz und Dauerlast sind nicht gerechnet.

### Offen, bevor bestellt wird

- [x] USB-C-Buchse gewählt, Ausschnitt und Dichtfläche nach Datenblatt (`gehaeuse/quelle/boden.py`)
- [ ] Akku: genaue Maße und Gewicht des gekauften Modells; Anbieter weichen ab
- [x] Luftdrucksensor weggelassen
- [x] Zusammenbau am Rechner geprüft (`gehaeuse/quelle/pruefen_montage.py`)
- [ ] Dichtring der USB-Buchse beschaffen, Sitz und Spalt (0,8 bis 1,0 mm) am ersten Gehäuse prüfen
- [ ] Gurtband: hält es in der flacheren Rinne?
- [ ] Empfang von GPS und Bluetooth am Gurt
- [ ] Dichtheit: gedruckte Schale kann durchlässig sein, vorher tauchen
- [ ] Schaltung, Laden und Akku von einer Fachperson prüfen lassen

## 5. Firmware und App

- **Firmware:** [`firmware/`](firmware), Aufzeichnung und Bluetooth in
  [`docs/FORMAT.md`](docs/FORMAT.md). Gebaut und in der Simulation geprüft, auf
  echter Hardware noch nicht.
- **App:** [`APP.md`](APP.md) mit Sportarten, Auswertungen, Grenzen und Reihenfolge.
- **Untertritt und Hinterhand** brauchen zwei weitere eigene Sensoren an den
  Hinterbeinen. Zurückgestellt; zuerst kommt der Gurtsensor.

## 6. Prüfen, ob die Zahlen stimmen

Zielwerte und Vergleiche stehen in `APP.md` §8. Zum Einordnen Alogo in der
[Studie](https://pmc.ncbi.nlm.nih.gov/articles/PMC10181332/): 10,5–20,7 %
Abweichung bei Galoppsprüngen, 5,5–29,2 % bei Sprüngen.

## 7. Eigenständig bleiben

Eigener Name, eigenes Gehäuse, eigene Texte und Formeln; keine Alogo-Software
oder -Daten übernehmen. Patente: In zwei Websuchen nichts gefunden, das ist
keine Freigabe. Vor einer Weitergabe oder einem Verkauf prüfen lassen.
