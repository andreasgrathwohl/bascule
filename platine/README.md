# Platine Rev. 1 bestellen

60 × 30 mm, 4 Lagen, 1,0 mm, beidseitig bestückt. Für die Fertigung sitzt sie in einem Rahmen von
76 × 71 mm, den JLCPCB für die beidseitige Bestückung verlangt. Du brichst sie an den Lochreihen heraus.

**Was geprüft ist:** Schaltplan, Leiterbahnen, Abstände, Lieferbarkeit und Passform im Gehäuse, alles
am Rechner und gegen die Datenblätter. **Was nicht geprüft ist:** Diese Platine wurde noch nie gebaut.
Miss deshalb vorher die Funkreichweite: ein ESP32-S3-Entwicklungsboard mit Akku und USB-Stecker im gedruckten Gehäuse am Gurt, Handy in 20 m Abstand. Reicht es dort nicht, reicht es auch mit dieser Platine nicht. Bestelle zuerst nur 5 Stück und lass vorher eine Person mit Elektronik-Erfahrung über Laden und
Akku schauen (Schaltplan: `fertigung/bascule-schaltplan.pdf`). Den Ablauf nach der Lieferung beschreibt „Erster Test“.

## Bestellen bei jlcpcb.com

1. **„Order now“**, dann `fertigung/bascule-gerber.zip` hochladen.
2. Leiterplatte so einstellen, alles andere bleibt wie vorgegeben:

   | Feld | Wert |
   |---|---|
   | Base Material | FR-4 |
   | Layers | 4 |
   | Dimensions | 76 × 71 mm (steht schon da) |
   | PCB Qty | 5 |
   | Different Design | 1 |
   | Delivery Format | Single PCB (der Rahmen ist Teil der Datei) |
   | PCB Thickness | **1.0** (nichts anderes nehmen, das Gehäuse ist darauf ausgelegt) |
   | Surface Finish | **ENIG** |
   | Outer / Inner Copper | 1 oz / 0.5 oz |
   | Via Covering | **„Epoxy Filled & Capped“**. Pflicht: Unter U3 und U7 liegen Löcher in den Lötflächen, die offen das Lot ansaugen |
   | Min via hole / diameter | 0.3 mm / 0.5 mm |
   | Mark on PCB | Order Number (Specify Position) |

3. **„PCB Assembly“** einschalten:

   | Feld | Wert |
   |---|---|
   | PCBA Type | **Standard** |
   | Assembly Side | **Both Sides** |
   | PCBA Qty | 5 (oder 2, dann bleiben 3 leere Platinen) |
   | Edge Rails / Fiducials | Added by Customer |
   | Confirm Parts Placement | **Yes** |

4. `fertigung/bascule-bom.csv` und `fertigung/bascule-cpl.csv` hochladen. Alle Zeilen müssen grün
   sein. Fehlt ein Teil, nicht gegen ein ähnliches tauschen, sondern melden.
5. In der **Vorschau** prüfen:
   - Der Punkt an Pin 1 passt bei allen Chips zur Markierung auf der Platine
     (`fertigung/bestueckung-oben.png`, `bestueckung-unten.png`).
   - **J1 (USB-Buchse):** Die Öffnung zeigt zur langen Kante, über die sie 1,5 mm hinausragt. Für diese
     Buchse gibt es keine Vorlage bei LCSC, ihr Winkel in der Datei ist deshalb nur angenommen.
   - **U1** liegt mit allen Pads auf den Flächen, die Antenne zeigt zur kupferfreien Kante.
   - **D1:** Die Kathode (grüner Strich auf dem Bauteil) zeigt zur USB-Buchse.
   - Steht ein Teil falsch, in der Vorschau drehen. Die Platine selbst stimmt dann trotzdem.
6. In das Feld **„PCBA Remark“** kopieren:

   > J1 (C55381810) is a waterproof USB-C receptacle. Its opening must face the board edge and overhangs
   > the edge by 1.5 mm. Pads A1/B12 are on the left when viewed from the top with the opening facing
   > down. Please solder all four shell legs of J1 (paste is overprinted there). Please confirm the orientation of J1, U1-U8 and D1 with me before assembly.

7. Zahlen. JLCPCB schickt danach ein Bild der Bestückung zur Freigabe. Erst freigeben, wenn J1 stimmt.

**Kosten:** Bauteile für 5 Platinen rund 216 $ (Stand 29.12.2026, `python3 quelle/bestand.py 5` fragt neu
ab). Dazu kommen Leiterplatte, Einrichtung für zwei Seiten, Versand und Einfuhrumsatzsteuer; den
genauen Preis zeigt JLCPCB vor dem Bezahlen.

## Getrennt bestellen

- **Akku:** LiPo 1S 3,7 V, höchstens 36 × 25 × 5 mm, **mit Schutzschaltung**, Ladestrom 200 mA oder mehr erlaubt, **Laden bis mindestens 45 °C erlaubt** (steht im Datenblatt der Zelle, besser 60 °C), offene Kabel
- **Dichtung der USB-Buchse:** Silikonring außen 10,6 × 4,9 mm, 1,5 mm dick, zur Buchse passend (beim Hersteller HX der Buchse anfragen)
- Schrauben und Gehäuse: siehe [PLAN.md](../PLAN.md)

## Erster Test

1. Platine herausbrechen, Kanten glatt feilen. **Noch keinen Akku anlöten.**
2. Widerstand zwischen `3V3` und `GND` messen: Unter 100 Ω liegt ein Kurzschluss vor, dann aufhören.
3. USB über ein Netzteil mit Strombegrenzung (100 mA) anschließen. `3V3` muss 3,2 bis 3,4 V zeigen. An den
   Akkupads stehen ohne Akku wechselnde Werte bis 4,2 V, das ist normal.
4. USB an den Rechner: Der ESP32-S3 meldet sich als serielle Schnittstelle. Erscheint er nicht, `BOOT`
   an `GND` halten, `EN` kurz an `GND` tippen, dann `BOOT` loslassen. Das geht auch später mit Akku. Firmware wie in [firmware/README.md](../firmware/README.md) aufspielen.
5. USB abziehen und den Akku anlöten: rot an **+**, schwarz an **−**. Falsch herum zerstört er die Platine.
6. Laden unter Aufsicht auf nicht brennbarer Unterlage. Strom rund 200 mA, Schluss bei 4,2 V. Wird der Akku
   warm, sofort abziehen.

## Was auf der Platine sitzt

| | Bauteil | Aufgabe |
|---|---|---|
| U1 | ESP32-S3-MINI-1-N8 | Rechner, Bluetooth, WLAN; Antenne am linken Rand |
| U2 | LSM6DSV16X | Beschleunigung bis 16 g, Drehung bis 2000 °/s |
| U3 | W25N04KV | 512 MB Speicher, fest verlötet |
| U4, U5 | SAM-M10Q, TPS22917 | GPS mit Antenne, abschaltbar |
| U7 | BQ25185 | lädt mit 200 mA bis 4,2 V, versorgt bei USB das Gerät direkt |
| U8 | RT9080-33 | 3,3 V |
| J1, U6 | USB-C IPX7, USBLC6 | Laden und Daten, Schutz gegen Entladung |
| RT1 | NTC 10k | Temperatur unter dem Akku. Die Firmware stoppt das Laden über 43 °C; unabhängig davon stoppt U7 bei etwa 1 °C und 60 °C |

**Abweichung vom Plan:** Der LSM6DSV80X (zusätzlicher Messbereich bis 80 g) ist bei JLCPCB nicht auf Lager.
Der LSM6DSV16X passt auf dieselben Pads und misst bis 16 g; harte Stöße darüber werden abgeschnitten. Die
Firmware erkennt beide. Ist der 80X wieder lieferbar, genügt in der Stückliste C46898862 statt C5267406.

## Dateien neu erzeugen

`quelle/design.py` ist die einzige Quelle für Schaltung, Bauteile und Plätze. `quelle/bauen.sh` erzeugt daraus
alles in `kicad/` und `fertigung/` und bricht ab, wenn eine Prüfung fehlschlägt. Es braucht Docker mit
`kicad/kicad:9.0.9`. Die Leiterbahnen stehen in `kicad/bascule.ses`; nach Änderungen an Netzen oder Plätzen
`quelle/bauen.sh --neu-verlegen` (braucht zusätzlich freerouting 2.6.0).
