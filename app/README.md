# App

React, TypeScript, Capacitor. Alles bleibt auf dem Gerät, kein Konto, kein Server.

| | |
|---|---|
| im Browser entwickeln | `npm install && npm run dev` |
| prüfen | `npm test`, `npm run typecheck`, `npm run build && node e2e/weg.mjs` |
| Handy-Projekte auffrischen | `npm run sync` (Node ab 24) |
| Android | `npx cap open android`, dann in Android Studio starten; ohne: `cd android && ./gradlew assembleDebug` |
| iPhone, iPad | `npx cap open ios`, braucht einen Mac mit Xcode |

Ohne Sensor: Seite „Sensor“, dann „Beispielsensor verbinden“. Er spricht dasselbe
Protokoll wie die Firmware und liefert 22 künstliche Ritte aus Dressur, Springen und Gelände.

## Aufbau

- `src/sensor`: Bluetooth, Protokoll, Übertragung. Jede Seite wird geprüft, ein Abbruch
  setzt an derselben Stelle fort. Der Sensor darf einen Ritt erst überschreiben, wenn
  er vom Handy zurückgelesen und heil ist.
- `src/data`: Pferde, Ritte, Dateien.
- `src/analysis`: Auswertung im Hintergrund, Vergleich mit dem Üblichen, Sätze.
- `src/ui`: Seiten. `src/demo`: Beispielsensor.

## Noch offen

- **Bluetooth ist mit echtem Sensor ungetestet**, ebenso die App auf jedem echten Gerät.
  Die Android-Fassung lässt sich bauen, für iPhone und iPad ist auch das ungeprüft.
- Übertragung nur bei geöffneter App; Sicherung und Umzug auf ein anderes Gerät fehlen.
- Boden eintragen im Gelände, Ereignisse in der Entwicklung (Hufschmied, Sattel), Livebild, dunkles Aussehen.
- Schwellen für „als üblich“ sind Annahmen (`MARGIN` in `insight.ts`).
- App-Symbol ist noch das von Capacitor.
