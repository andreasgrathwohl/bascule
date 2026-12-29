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
| Bewegung | Auf und Ab aus der zweimal aufsummierten Beschleunigung je Ablauf. Gleichmaß vergleicht im Trab beide Hälften. |
| Sprung | Lange fast schwerelose Phase mit Landestoß, deutlich länger als im eigenen Galopp. Höhe über der mittleren Galopphöhe, auf ebenem Boden. |
| Links-/Rechtsgalopp | Beide sind Spiegelbilder. Welche Seite links ist, lernt die Rechnung je Pferd aus den Bögen und merkt es sich (`leadReference`). |

## Was das noch nicht kann

- **Alle Grenzwerte sind Annahmen.** Das künstliche Pferd zeigt nur, dass die Rechnung
  stimmt, nicht, dass sie zu einem echten Pferd passt. Dafür braucht es Ritte mit Video.
- Kleine Sprünge, kaum höher als ein Galoppsprung, werden übersehen. Bocken kann als Sprung zählen.
- Die Weite ist Tempo mal Flugzeit und braucht GPS, in der Halle fehlt sie.
- Wird ein ganzer Ritt nur im Außengalopp geritten und ist das Pferd noch unbekannt, sind links und rechts vertauscht.
- Leichttraben senkt das Gleichmaß; erkannt und getrennt wird es noch nicht.
- Übergänge sitzen auf etwa anderthalb Sekunden genau.
- Übliche Bereiche, Karte, Zieltempo und Steigung fehlen.
- Tölt und Pass sind nicht vorgesehen.
