# Auswertung

Rechnet aus den Rohdaten eines Ritts Gangart, Hand und Takt. Ohne Oberfläche und
ohne fremde Pakete, läuft unverändert am PC und später in der App.

- `npm test` prüft die Rechnung an einem künstlichen Pferd (Node ab 22.18)
- `npm install && npm run typecheck` prüft die Typen
- `node ../tools/auswerten.mjs speicher.bin` wertet einen Ritt aus

| Schritt | Weg |
|---|---|
| Lage | Über 4 Sekunden gemittelt zeigt die Beschleunigung nach oben. Wie schief der Sensor sitzt, ist damit egal. |
| Gangart | Stärke und Tempo der Stöße nach oben. Passage gegen Galopp: Im Trab wiegt der Rumpf halb so schnell, wie er stößt. |
| Hand | Aufsummierte Drehung. Gewechselt ist, wenn es mehr als 100° andersherum ging, also mehr als eine Ecke. Lange Geraden zählen zu keiner Hand. |
| Takt | Dauer jedes Ablaufs gegen den Mittelwert der Nachbarn. Über 6 % daneben gilt als Taktverlust. |

## Was das noch nicht kann

- **Alle Grenzwerte sind Annahmen.** Das künstliche Pferd zeigt nur, dass die Rechnung
  stimmt, nicht, dass sie zu einem echten Pferd passt. Dafür braucht es Ritte mit Video.
- Sprünge werden noch nicht erkannt und erscheinen deshalb als Taktverlust.
- Rechts- und Linksgalopp fehlen, ebenso Auf und Ab, Schwebephase und Gleichmaß.
- Tölt und Pass sind nicht vorgesehen.
