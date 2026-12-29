# Gehäuse

Dichtes Gehäuse für die Platine Rev. 1, **64,2 × 34,2 × 14,7 mm**. Noch nie gedruckt oder zusammengebaut.
Geprüft ist es nur am Rechner.

| Datei | Teil |
|---|---|
| `bascule-shell.*` | Schale |
| `bascule-base.*` | Boden mit angeformter USB-Wand |
| `bascule-keile.*` | Keile in fünf Dicken (1,0 bis 1,4 mm, je zwei Stück; ein bis fünf Kerben) |
| `bascule-komplett.step` | alles zusammengebaut, zum Ansehen |

**Drucken:** PA12 im Pulverdruck (MJF oder SLS). Die Wände sind 1,6 mm dick, an der USB-Buchse 0,9 mm. Im
Filamentdruck (PETG) sind die Zunge und die Rippe an der USB-Wand ohne Stützen unsicher.

**Außerdem:** 4 Senkkopfschrauben für Kunststoff **2 × 10 mm** (bisher 2 × 6), Dichtring der USB-Buchse
(außen 10,6 × 4,9 mm, 1,5 mm dick), neutral vernetzendes Silikon.

## Zusammenbauen

Erst einmal ganz ohne Silikon probieren.

1. **Akku anlöten** (siehe [platine/README.md](../platine/README.md)) und flach auf die Platine legen. Die Drähte
   liegen neben dem GPS, nicht auf oder unter dem Akku.
2. **Dichtring** auf die Nase der USB-Buchse schieben, bis er am Gehäuse der Buchse anliegt.
3. **Platine auf den Boden legen:** etwa 1 mm von der USB-Wand weg gerade absenken, bis sie auf den Pfosten liegt.
   Direkt an der Wand geht es nicht, die Nase stößt sonst an.
4. **Nach vorn schieben,** bis die Nase in der Öffnung sitzt und der Ring gepresst ist. Dabei mit einem Finger außen gegen
   die USB-Wand halten.
5. **Zwei Keile** (zuerst 1,3 mm, vier Kerben) hinten links und rechts zwischen Platine und Schraubsäule stecken.
   Die Wand dabei leicht andrücken und den Spalt zwischen Buchse und Wand messen: **0,8 bis 0,9 mm**. Ist er größer, dickere Keile nehmen, ist er kleiner, dünnere.
   Beide Seiten bekommen dieselbe Dicke. Nach dem Schließen gibt die Wand noch etwa 0,2 bis 0,3 mm nach (gerechnet mit 30 N
   Ringdruck); der Hersteller verlangt am Ende 0,8 bis 1,0 mm. Ob das passt, zeigt erst der Tauchtest.
6. **Silikon auftragen:** eine dünne, lückenlose Raupe um den Rand des Bodens und ohne Absatz weiter an beiden
   Seiten und oben an der USB-Wand. Kein Silikon in die USB-Öffnung.
7. **Schale gerade von oben aufsetzen.** Die Zunge oben an der USB-Wand muss in die Nut der Schale. Dafür die USB-Wand
   leicht zur Platine drücken.
8. **Vier Schrauben** von unten eindrehen, über Kreuz, nur handfest. Einen Tropfen Silikon auf jeden Schraubenkopf.
9. Rinne außen um USB-Wand und Boden mit Silikon füllen und glatt abziehen. Nach Angabe des Herstellers aushärten lassen.
10. **Dichtheit prüfen,** bevor Elektronik hineinkommt: leeres Gehäuse mit eingelegtem Papier 30 Minuten
    in 1 m Tiefe legen. Danach erst das echte Gerät bauen.

Zum Öffnen die Fuge aufschneiden; die Keile halten die Platine, bis sie herausgezogen werden.

## Akku

- Die Schale darf nie auf den Akku drücken. Über einem 5 mm dicken Akku bleibt 1 mm Luft. Ist der Akku dicker, passt er nicht.
- Diese Luft ist auch der Platz, wenn der Akku mit der Zeit dicker wird. Lässt sich das Gehäuse nicht mehr
  leicht schließen oder wölbt es sich, das Gerät nicht mehr laden oder tragen.
- Ein harter Schlag (etwa ein Huf) kann die Decke trotzdem bis auf den Akku drücken, siehe Belastung. Danach das Gerät öffnen und
  den Akku ansehen, bevor du es wieder lädst.

## Dichtung

Es gibt drei Stellen: den Ring zwischen USB-Buchse und Wand, die Silikonfuge um Boden und USB-Wand (0,2 bis
0,25 mm, außen zur Rinne erweitert) und die Schraubenköpfe. Der Ring liegt ganz auf einem einzigen Teil, die
Silikonfuge kreuzt ihn nicht. **Nichts davon ist erprobt.** PA12 aus dem Pulverdruck kann selbst
Wasser durchlassen; wenn der Tauchtest das zeigt, das Teil versiegeln.

## Belastung

150 N von außen auf die Gurtrinne, gerechnet mit `quelle/last.py`, alte und neue Schale auf dieselbe Weise:

| | alt (Wand 2,0 mm) | neu (Wand 1,6 mm) |
|---|---|---|
| Luft zwischen Decke und Akku | 0,7 mm | 1,0 mm |
| Decke senkt sich zum Akku | 0,50 mm | 0,49 mm |
| Höchste Spannung ohne kleinste Ecken | 7,7 MPa | 6,9 MPa |
| Dieselbe Kraft auf nur 10 × 10 mm | 0,94 mm | 0,86 mm |

Annahmen: PA12 bei 40 °C mit 1.250 MPa Steifigkeit, kurz belastet, Schale allein ohne Hilfe von Boden, Schrauben und
Kleber. Steifigkeit und Festigkeit sind angenommen, nicht gemessen. Dünner geht die Wand nur, weil die Gurtrinne jetzt 0,5 statt
0,8 mm tief ist und die Decke daneben dick bleibt. In der letzten Zeile hätte die alte Decke den Akku berührt; jetzt
bleiben 0,14 mm. Ab etwa 170 N auf 1 cm² berührt sie ihn.
Dauerlast, Stürze und Tritte sind nicht gerechnet.

## Dateien neu erzeugen

Quelle sind `quelle/schale.py` und `quelle/boden.py` (Python mit `cadquery`):

    cd gehaeuse/quelle
    python schale.py ..               # schreibt alle Dateien
    python pruefen_montage.py ..      # prüft den ganzen Zusammenbau, rund eine halbe Minute

`pruefen_montage.py` vergleicht zuerst mit der Platine in `platine/` und geht dann jeden Schritt von oben durch. Es endet
mit Fehler, wenn etwas anstößt. Die `*.part.txt` sind der ältere Entwurf und werden nicht mehr benutzt.
