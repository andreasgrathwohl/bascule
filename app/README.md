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
- `src/data`: Pferde, Ritte, Dateien. `backup.ts` schreibt und liest die Sicherung: eine Datei,
  Aufbau in [docs/FORMAT.md](../docs/FORMAT.md). Einspielen fügt nur hinzu und überschreibt nichts.
- `src/analysis`: Auswertung im Hintergrund, Vergleich mit dem Üblichen, Sätze.
- Live rechnet mit `auswertung/src/live.ts`, denselben Rechenwegen wie der fertige Ritt.
- `src/training`: Pläne (`plan.ts`), Ablauf und Ansagen (`coach.ts`, reine Rechnung), Stimme und
  Vibration (`voice.ts`), laufendes Training (`session.ts`).
- `src/ui`: Seiten. `src/demo`: Beispielsensor.

## Noch offen

- **Bluetooth ist mit echtem Sensor ungetestet**, ebenso die App auf jedem echten Gerät.
  Die Android-Fassung lässt sich bauen, für iPhone und iPad ist auch das ungeprüft.
- Übertragung nur bei geöffneter App. Das Teilen-Fenster der Sicherung und eine Sicherung über
  Hunderte MB sind nur im Browser geprüft, nicht auf einem Handy.
- Stimme, Vibration und Mitteilungen im Training sind auf keinem echten Handy geprüft. Tempo live
  braucht die Firmware ab dem Stand mit Tempo in „Zustand“.
- Ereignisse in der Entwicklung (Hufschmied, Sattel).
- Schwellen für „als üblich“ sind Annahmen (`MARGIN` in `insight.ts`).
- App-Symbol ist noch das von Capacitor.
