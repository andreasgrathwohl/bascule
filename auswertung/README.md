# Auswertung

Rechnet aus den Rohdaten eines Ritts Gangart, Hand, Takt, Bewegung und Sprünge. Ohne Oberfläche und
ohne fremde Pakete, läuft unverändert am PC und später in der App.

- `npm test` prüft die Rechnung an einem künstlichen Pferd (Node ab 22.18)
- `npm install && npm run typecheck` prüft die Typen
- `node ../tools/auswerten.mjs speicher.bin` wertet einen Ritt aus

| Schritt | Weg |
|---|---|
| Lage | Über 4 Sekunden gemittelt zeigt die Beschleunigung nach oben. Wie schief der Sensor sitzt, ist damit egal. |
| Gangart | Stärke und Tempo der Stöße nach oben. Passage gegen Galopp: Im Trab wiegt der Rumpf halb so schnell, wie er stößt. |
| Hand | Aufsummierte Drehung. Gewechselt ist, wenn es mehr als 100° andersherum ging, also mehr als eine Ecke. Lange Geraden zählen zu keiner Hand. |
| Takt | Dauer jedes Ablaufs gegen den mittleren Wert der Nachbarn. Über 6 % daneben gilt als Taktverlust, außer nahe an Übergang und Sprung. |
| Bewegung | Vertikale Bewegung aus der zweimal aufsummierten Beschleunigung je Ablauf. Gleichmaß vergleicht im Trab beide Hälften. |
| Sprung | Lange fast schwerelose Phase mit Landestoß, deutlich länger als im eigenen Galopp. Höhe über der mittleren Galopphöhe, auf ebenem Boden. |
| Strecke | Weg aus dem GPS-Tempo. Höhe aus GPS-Höhe und GPS-Steiggeschwindigkeit zusammen, Steigung über 50 m Weg. |
| Nachlassen | Galoppsprünge des ersten gegen das letzte Drittel, nur bei gleichem Tempo und gleicher Steigung. |
| Zeit je Sprung | Tempo rund um den Sprung gegen das Tempo davor und danach. In Folgen und bei Tempowechsel keine Aussage. |
| Links-/Rechtsgalopp | Beide sind Spiegelbilder. Welche Seite links ist, lernt die Rechnung je Pferd aus den Bögen und merkt es sich (`leadReference`). |

## Was das noch nicht kann

- **Alle Grenzwerte sind Annahmen.** Das künstliche Pferd zeigt nur, dass die Rechnung
  stimmt, nicht, dass sie zu einem echten Pferd passt. Dafür braucht es Ritte mit Video.
- Kleine Sprünge, kaum höher als ein Galoppsprung, werden übersehen. Bocken kann als Sprung zählen.
- Die Weite ist Tempo mal Flugzeit und braucht GPS, in der Halle fehlt sie.
- Wird ein ganzer Ritt nur im Außengalopp geritten und ist das Pferd noch unbekannt, sind links und rechts vertauscht.
- Leichttraben senkt das Gleichmaß; erkannt und getrennt wird es noch nicht.
- Übergänge sitzen auf etwa anderthalb Sekunden genau.
- Auf schrägem Boden stimmt die Sprunghöhe schlechter. Das GPS schwankt in echt anders als im künstlichen Ritt, vor allem unter Bäumen.
- GPS kommt zehnmal pro Sekunde. Mit den Bewegungsdaten verrechnet würden Tempo und Zeit je Sprung genauer; das fehlt noch.
- Tölt und Pass sind nicht vorgesehen.

## Livebild

`src/live.ts` rechnet laufend auf den letzten zwölf Sekunden, mit den Mittelwerten (60 Hz),
die der Sensor per Bluetooth schickt. Gangart nach höchstens fünf Sekunden, ein Sprung gut
eine Sekunde nach der Landung. An künstlichen Ritten geprüft: Zeiten je Gangart und Hand
weichen höchstens fünf Sekunden vom fertigen Ritt ab.

## Echten Ritt prüfen

In der App „Teilen“, „Ganzer Ritt“, dann `node ritt.mjs <Datei>`. Zeigt je Fenster Gangart, Frequenz und Tempo aus dem GPS,
mit `von bis` in Sekunden eine Stelle im Einzelnen. Ritte enthalten echte Orte und gehören nicht ins Repo.
