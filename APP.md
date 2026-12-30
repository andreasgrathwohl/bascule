# Bascule – Plan für die App

Entwurf der Bildschirme (bedienbar): <https://claude.ai/artifact/R7k7eRKTg2eN91vonjGSNb>
Stand: 2026-12-29. Das Gerüst steht ([app/](app)): Pferde, Übertragung vom
Sensor, Rittliste, Entwicklung je Pferd, Dressur-, Spring- und Geländeseite. Dazu Livebild und Sicherung in eine Datei. Die Auswertung
([auswertung/](auswertung)) kann Gangart, Hand, Takt, Bewegung, Sprünge, Links-/Rechtsgalopp, Strecke, Tempo und Steigung, geprüft nur an künstlichen Ritten.

## 1. Worum es geht

Die Auswertung ist das Produkt. Jede Seite beginnt mit einem Satz, der sagt, was
an diesem Ritt auffällt, und erst dann mit Zahlen.

1. **Was haben wir gemacht?** Gangarten, Hände, Strecke, Sprünge.
2. **Wie war es gegen das Übliche dieses Pferds?** Nicht gegen andere Pferde.
3. **Wo im Ritt ist es passiert?** Jeder Befund führt zur Stelle.
4. **Entwickelt sich etwas?** Über Wochen, mit Hufschmied, Sattel und Pausen.

**„Üblich“** ist der Bereich aus den letzten zwölf vergleichbaren Ritten: gleiche
Sportart, Gangart, Hand und Boden. Unter sechs Ritten zeigt die App nur die Werte.
**Jeder Wert trägt seine Unsicherheit.** Auffällig heißt: außerhalb des üblichen
Bereichs *und* weiter weg, als die Messung schwankt.

## 2. Drei Sportarten

Der Sensor nimmt immer alles auf. Die Sportart bestimmt nur, welche Auswertung
vorn steht. Sie lässt sich nach dem Ritt ändern, auch für einen Abschnitt
(Dressurarbeit vor dem Springen).

Bedeutung der Spalte „Sicher?“: **misst** = direkt aus den Daten · **schätzt** =
über ein Rechenmodell, am eigenen Pferd zu prüfen · **Hinweis** = nur im Vergleich
zu sich selbst brauchbar · **+Bein** = braucht zusätzliche eigene Sensoren (§3).

### Alle Sportarten

| Wert | Weg | Sicher? |
|---|---|---|
| Gangart, Minuten je Gangart | Muster und Takt der Bewegung | misst |
| **Linke / rechte Hand**, Minuten und Wechsel | Drehrate und GPS-Kurs über mehrere Sekunden; Geraden zwischen zwei Bögen zählen zur Hand davor | schätzt; Bahnregeln der Halle prüfen |
| Rechts- / Linksgalopp, Außengalopp | seitliche Bewegung und Drehung im Galoppsprung, verglichen mit der Hand | schätzt |
| Übergänge, Pausen, Trainingsblöcke | Wechsel der Gangart | misst |
| Strecke, Tempo, Sprunglänge | GPS | misst draußen, **fehlt in der Halle** |
| Belastung | Summe der Stöße und Arbeit je Gangart | schätzt |

### Dressur

| Wert | Weg | Sicher? |
|---|---|---|
| Zeit je Gangart **und** Hand | siehe oben, als Tabelle und geteilter Verlauf | schätzt |
| **Taktreinheit** | Schwankung von Tritt zu Tritt, getrennt nach Gangart; Stellen mit Taktverlust | misst |
| Reihenfolge der Beine (passartiger Schritt, Viertakt im Galopp) | Auffußen jedes Beins | **+Bein**, vier Sensoren |
| **Bewegung**: vertikale Bewegung, Schwebephase | Weg nach oben je Tritt, Zeit nahe der Schwerelosigkeit | schätzt |
| Gleichmaß links/rechts im Trab | Unterschied der beiden Tritthälften; Leichttraben verfälscht und wird getrennt | schätzt |
| Tempo halten in Verstärkung und Versammlung | Takt, vertikale Bewegung, draußen Tempo in m/min und Trittlänge | misst / schätzt |
| Bögen: Größe, gleichmäßige Biegelinie | Drehrate mit Tempo, draußen GPS | schätzt |
| **Untertritt** | Winkel, um den das Hinterbein nach vorn greift, je Seite | **+Bein**, zwei Sensoren hinten |
| Übertreten in Zentimetern | zusätzlich vorn und eine Eichung an Hufspuren | **+Bein**, vier Sensoren |
| **Gewichtsaufnahme der Hinterhand** | Gurt: Rumpf vorn höher als im Arbeitstrab. Mit Beinsensoren: Standzeit hinten, zeitlicher Abstand diagonaler Beine | nur **Hinweis**, auch mit Beinsensoren |

Eine Last in Kilogramm oder Prozent zeigt die App nie: Das messen nur Kraftplatten.

### Springen

| Wert | Weg | Sicher? |
|---|---|---|
| Sprünge erkennen, Zahl, Rhythmus im Parcours | Absprung, Flug, Landestoß | misst |
| Höhe, Weite, Absprungwinkel, Bahn | Flugzeit und Bewegung zwischen Absprung und Landung | schätzt |
| Landestoß | ±80-g-Kanal | misst am Gurt, nicht am Bein |
| Anritt: letzte vier Galoppsprünge, Tempo, Takt | je Galoppsprung | misst / schätzt |
| Galoppsprünge zwischen Hindernissen | zählen | misst |
| Zu dicht, passend, zu weit | letzter Galoppsprung gegen den eigenen üblichen | schätzt |
| Ermüdung | erste gegen letzte Sprünge des Ritts | misst als Trend |

Die Höhe ist der Weg des Sensors, nicht die Höhe des Hindernisses.

### Gelände

| Wert | Weg | Sicher? |
|---|---|---|
| Karte, Tempo je Abschnitt, Zieltempo und Idealzeit | GPS | misst |
| Zeitverlust an jedem Sprung | Tempo davor und danach gegen das Mittel | schätzt |
| Steigung, Höhenmeter | GPS, mit Luftdrucksensor deutlich besser | schätzt |
| Galopp bergauf, bergab, je Boden | Sprunglänge und Takt nach Steigung; Boden trägt man ein | misst / schätzt |
| Nachlassen über die Strecke | gleiche Steigung, früh gegen spät | schätzt |
| Erholung nach dem Galopp | nur die Zeit bis zum ruhigen Schritt; **ein Puls fehlt** | Hinweis |

## 3. Untertritt und Hinterhand: der ehrliche Weg

Ein Sensor am Gurt spürt den Rumpf, nicht die Beine. Eine App, die daraus einen
Untertritt in Zentimetern macht, rät. Deshalb zwei Stufen:

- **Stufe 1, nur Gurt:** Takt, Schwung, Hände, Gangarten, dazu die Neigung des
  Rumpfs als Hinweis. Verglichen wird nur innerhalb eines Ritts, weil der Sensor
  nie zweimal genau gleich sitzt.
- **Stufe 2, zurückgestellt: zwei weitere selbst gebaute Sensoren** an den hinteren Röhrbeinen,
  unter der Gamasche: dieselbe Firmware mit anderer Messstelle. Ohne GPS werden
  sie kleiner. Damit gibt es Untertritt je Seite, Auffußen und Standzeit hinten.

Firmware und Format können das schon unterscheiden und die Uhren abgleichen. Es
fehlt das Beingehäuse. Vorher klären: Sitz, Druck und Scheuern, und was
passiert, wenn das Pferd sich darauf tritt.

Was die Suche dazu ergab (nur Auszüge gelesen, die Volltexte waren von hier nicht
abrufbar): Beinsensoren sind der Weg, der für Auffußen
[am genauesten](https://pmc.ncbi.nlm.nih.gov/articles/PMC8312981/) war; Sensoren am
Rumpf liefern dafür nur begrenzt Werte
([Übersicht](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10386433/)).
In der Piaffe trug die Hinterhand
[anteilig mehr](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7915051/) als in Trab und
Passage. Ob die Rumpfneigung das am Gurt sichtbar macht, ist offen;
[eine Studie](https://pmc.ncbi.nlm.nih.gov/articles/PMC5623309) untersuchte
den Zusammenhang an drei Pferden. Eine Prüfung von Untertritt
in der Versammlung mit solchen Sensoren habe ich nicht gefunden. Vor dem Bau von
Stufe 2 die Volltexte lesen.

## 4. Die Bildschirme

| Seite | Kern |
|---|---|
| **Pferde** | neuer Ritt vom Sensor, je Pferd ein Satz und das Muster des letzten Ritts |
| **Oben auf jedem Ritt** | was auffällt: Wert, üblicher Bereich, was es heißen kann, was man als Nächstes tun kann. Antippen führt zur Stelle; jeder Wert erklärt sich auf Tippen |
| **Ritt: Dressur** | nach Hand geteilter Verlauf: oben links, unten rechts, Farbe = Gangart. Darunter Gangart × Hand, Takt jedes Tritts, Bewegung, Hinterhand |
| **Ritt: Springen** | der Parcours als Reihe von Bögen mit den Galoppsprüngen dazwischen; je Sprung Flug über den anderen, Anritt, Landestoß; alle zusammen gegen das Übliche |
| **Ritt: Gelände** | Spur nach Tempo, Tempo über Höhenprofil, Zieltempo wählbar; Galopp nach Steigung, früh gegen spät; Zeit je Sprung. Ohne Kartenbild, weil dafür der Ort des Stalls ins Netz müsste. Boden mit zwei Tipps eintragen, bei Bedarf je Galoppstrecke |
| **Intervalle** (im Ritt) | Zeit, Tempo und Galoppsprung je Intervall, letztes gegen erstes |
| **Training** | Pläne aus Aufwärmen, Intervallen, Pausen und Ausreiten; beim Reiten groß die Gangart und die Restzeit, dazu Stimme und Vibration |
| **Entwicklung** (auf der Pferdeseite) | ein Wert über zwölf Ritte mit üblichem Bereich; später mit Ereignissen wie Hufschmied und Sattel |
| **Live** | aus der Ferne lesbar, Farbe = Gangart; Dressur zeigt die Zeit je Hand, Springen die Sprünge, Gelände die Zeit je Gangart und das Tempo |
| **Vergleich (Tablet)** | zwei Sprünge oder Ritte übereinander, Video daneben |
| **Sensor** | koppeln am Kabel, Akku, Speicher, Messstelle |

**Kein endloses Scrollen:** Ein Ritt besteht aus kurzen Teilen mit einer Leiste, die
beim Scrollen oben stehen bleibt. Eine Ritt-Seite ist höchstens 1,4 Bildschirme hoch, die Pferdeseite
höchstens 1,7; `app/e2e/weg.mjs` misst das nach. Lange Listen zeigen zuerst die neuesten.

**Tablet ist kein großes Handy:** Ab 760 px steht die Navigation links und zwei
zusammengehörige Teile nebeneinander (Strecke und Tempo, Sprünge und Werte).
Ab 1040 px bleibt zusätzlich die Rittliste stehen, und es beginnt gleich beim zuletzt
gerittenen Pferd. Die Entwicklung zeigt sechs Werte auf einmal statt einen.

**Gestaltung:** Der Ritt ist ein Bild, das man wiedererkennt: ein Muster aus
Balken, deren Farbe die Gangart und deren Höhe die Bewegung zeigt. Es zieht sich
durch alle Seiten. Graublau Schritt, Blau Trab, Nachtblau Galopp; Orange
gehört allein den Sprüngen und Auffälligkeiten, Fokus und Links sind blau, Löschen ist rot. Kontrast für
draußen: Flächen in Diagrammen mindestens 3:1 gegen den Grund. Ein dunkles Aussehen gibt es noch nicht. Eine Schrift (Archivo), große
Zahlen, 44 px Tippfläche, keine Punktzahl und keine Ampel für „gut geritten“.

### Training

Der Trainer rechnet nur mit der Uhr, der Sensor ist Zugabe: Ohne ihn sagt die Stimme die Zeiten an,
mit ihm auch, wenn Gangart oder Tempo nicht zum Plan passen. Hinweise kommen erst nach einigen
Sekunden und höchstens alle 40 Sekunden, sonst redet das Handy dauernd (`RULES` in `coach.ts`).

Die Vorlagen sind Ausgangspunkte, keine Vorgaben für ein bestimmtes Pferd. Zahlen dafür: Tempo
350 bis 400 m/min und Schrittpausen von 3 bis 4 Minuten nach
[US Eventing](https://useventing.com/news-media/news/conditioning-the-event-horse-at-the-novice-and-training-levels)
und [IFCE](https://equipedia.ifce.fr/en/equipedia-the-universe-of-the-horse-ifce/riding/olympic-disciplines/training-and-training-schedules/directory-of-cantering-/-galloping-sessions),
zwei bis vier Galopps nach [Burger, Bern 2019](https://alumni.bfh.ch/dam/jcr:7dc00f6f-7387-4071-9e88-38b1406834a0/burger-vielseitig-trainiert-brennpunkt-pferd-2019.pdf),
3 Minuten Trab mit 1 Minute Schritt nach [ehorses](https://www.ehorses.de/magazin/wp-content/uploads/Whitepaper-ehorses-Trainingsplan.pdf).
Nach zwei ganz geschafften Trainings schlägt die App einen Schritt mehr vor, immer nur eine Sache
und höchstens ein Viertel. Diese Steigerung ist unsere eigene Annahme. Ob das Pferd so weit ist,
entscheiden Reiter, Trainer und Tierarzt: Einen Puls misst der Sensor nicht.

Bei gesperrtem Bildschirm hält das Betriebssystem die App an. Deshalb bleibt der Bildschirm an und
die Tasten lassen sich sperren; wird doch gesperrt, kommen die Wechsel als Mitteilungen.

## 5. Vom Sensor zum Satz

```
Seiten vom Sensor → prüfen → Proben mit Uhrzeit → Lage des Sensors bestimmen
→ Tritte und Sprünge finden → Gangart → Hand → Werte je Tritt
→ Abschnitte → Vergleich mit dem Üblichen → Satz
```

- **Lage zuerst:** Schwerkraft gibt oben und unten, Antritt und Trab geben vorn.
  So ist egal, wie schief der Sensor sitzt.
- **Grundeinheit ist der Tritt.** Zu jedem Tritt gehören Zeit, Gangart, Hand, Dauer,
  Vertikale Bewegung, Neigung, Tempo. Alles andere sind Fragen an diese Liste.
- **Sätze aus Regeln,** nicht erfunden: Jeder Satz nennt Wert, Vergleich und
  Stelle. Nichts Auffälliges heißt „alles wie üblich“.
- **Rohdaten bleiben.** Wird ein Rechenweg besser, rechnet die App alte Ritte neu.
- **Formeln mit Fassung:** Vergleiche nur zwischen Ritten derselben Fassung.

## 6. Technik

React, TypeScript und Capacitor für iPhone, iPad, Android; Bluetooth über
`bluetooth-le`. Auswertung als eigenes Paket ohne Oberfläche in einem
Hintergrund-Thread, am PC mit denselben Dateien prüfbar. Eine
JSON-Datei für Pferde und Ritte, je Ritt eine Datei mit Rohdaten und eine mit der
Auswertung; für einen Stall reicht das ohne Datenbank. Ein Konto auf dem
eigenen Server gleicht alle Geräte ab, geht aber auch ohne (`docs/SERVER.md`). Sicherung und
Umzug zwischen Handy und Tablet als eine Datei.

Eine Stunde sind rund 26 MB. Wie lange Bluetooth dafür braucht, zeigt erst
die Messung am Entwicklungsboard; dauert es zu lange, kommt WLAN dazu.

## 7. Reihenfolge

| Schritt | Ergebnis | Fertig, wenn |
|---|---|---|
| **A Auswertung am PC** | Tritte, Gangart, Hand aus aufgezeichneten Ritten | gegen Video geprüft, siehe §8 |
| **B App-Gerüst** | koppeln, übertragen, Pferde, Rittliste | 1 Stunde fehlerfrei übertragen, auch mit Abbruch |
| **C Dressur** | Hand, Gangart, Takt, Bewegung | Werte aus §8 erreicht |
| **D Springen** | Sprünge, Anritt, Vergleich | ebenso |
| **E Gelände** | Karte, Zieltempo, Steigung | ebenso |
| **F Verlauf und Live** | Übliches, Sätze, Trend | 12 Ritte je Pferd |
| **G Beinsensoren** | Untertritt, Standzeit hinten | Beingehäuse geprüft |

Dressur zuerst: Hand, Gangart und Takt brauchen alle anderen auch.

## 8. Prüfen

| Wert | Vergleich | Ziel |
|---|---|---|
| Gangart | Video, Minute für Minute | ≥ 95 % der Zeit |
| Hand | Video, Halle und Platz | ≥ 95 % der Zeit, Wechsel ± 1 |
| Rechts-/Linksgalopp | Video | ≥ 95 % der Galoppsprünge |
| Takt | Zeitlupe, 100 Tritte je Gangart | ± 2 % |
| Taktverlust | zwei Personen markieren am Video, ohne die Werte zu kennen | Übereinstimmung wie zwischen den beiden |
| Sprung erkannt | Video | ≥ 98 % |
| Höhe, Weite | Zeitlupe mit Messlatte | ≤ 10 % |
| Untertritt (Stufe 2) | Zeitlupe von der Seite, Marker an den Beinen | ± 3° |
| derselbe Ritt, zwei Sensoren | nebeneinander am Gurt | Unterschied kleiner als das angezeigte ± |

Die Zahlen im Entwurf, auch jedes ±, sind Beispiele. Die echten kommen aus dieser
Prüfung.

**Grenze:** Die App stellt keine Diagnose. Bleibt eine Auffälligkeit, ist das ein
Fall für Tierarzt oder Hufschmied.
