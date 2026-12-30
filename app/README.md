# App

React, TypeScript, Capacitor. Läuft ganz auf dem Gerät. Ein Konto auf dem eigenen Server (`docs/SERVER.md`) gleicht alle Geräte ab.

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
  Vibration (`voice.ts`, Wahl der Stimme `voices.ts`), laufendes Training (`session.ts`).
- `src/ui`: Seiten. `src/demo`: Beispielsensor.

## Apple Watch

Steckt in der iPhone-App (`ios/App/BasculeWatch`, Brücke `ios/App/App/WatchPlugin.swift`) und kommt mit ihr
auf die Uhr. Sie zeigt Gangart und Restzeit, tippt bei jedem Wechsel ans Handgelenk und zählt auch ohne
Verbindung weiter; Pause und Überspringen gehen nur mit Verbindung. Ablauf: Training auf dem iPhone
starten, dann Bascule auf der Uhr öffnen. Mit gesenktem Arm bleibt sie höchstens eine Stunde wach.

- Braucht watchOS 10 und die eigene Kennung `app.bascule.pferd.watchkitapp`.
- Ablauf prüfen, auch ohne Mac: erste Zeile in `ios/uhr-pruefen.swift`.

## Bedienen wie am iPhone

`src/ui/gestures.ts`: vom linken Rand zurück (die Seite davor liegt schon darunter), quer durch die Teile
eines Ritts, Blätter nach unten weg. Zurück heißt immer eine Ebene hoch (`above` in `App.tsx`), und die Seite
steht dort, wo man sie verlassen hat. Android nutzt seine eigene Zurück-Geste.

## Teilen und Vergleichen

- **Ritt teilen:** Bild (`ui/picture.ts`), Tabelle je Sekunde als CSV, Spur als GPX (enthält echte Orte), ganzer
  Ritt als kleine Sicherung für ein anderes Gerät. Am Pferd: alle Ritte als Tabelle.
- **Vergleichen:** zwei Ritte desselben Pferds, Wert für Wert (`analysis/compare.ts`). Fett ist nur, was
  deutlicher abweicht als die Messung schwankt; was besser ist, sagt die App nicht.
- Geprüft mit `node e2e/teilen.mjs`, neben `node e2e/weg.mjs`.

## Aufnehmen mit dem iPhone

Solange kein Sensor da ist, misst das iPhone selbst (`src/sensor/phone.ts`, `ios/App/App/PhonePlugin.swift`). Es
schreibt dasselbe Format wie der Sensor, daher läuft die ganze Auswertung unverändert.

- **Am Reiter:** Gangart, Hand, Takt, Tempo, Strecke. **Am Sattel:** dazu Sprünge und vertikale Bewegung, gröber.
- Mit erlaubtem Standort läuft es bei gesperrtem Bildschirm weiter. Bricht die App ab, holt sie den Ritt beim
  nächsten Öffnen aus der Datei.
- iPhone-Ritte werden nie mit Sensor-Ritten verglichen.
- Geprüft mit `node e2e/handy.mjs` und auf dem Mac mit `ios/handy-pruefen.swift`.

## Symbol

`node symbol/bauen.mjs` zeichnet App-Symbol und Startbild für alle Geräte neu.

## Noch offen

- **Bluetooth ist mit echtem Sensor ungetestet**, ebenso die App auf jedem echten Gerät.
  Android- und iPhone-Fassung lassen sich bauen.
- Übertragung nur bei geöffneter App. Das Teilen-Fenster der Sicherung und eine Sicherung über
  Hunderte MB sind nur im Browser geprüft, nicht auf einem Handy.
- Stimme, Vibration und Mitteilungen im Training sind auf keinem echten Handy geprüft. Tempo live
  braucht die Firmware ab dem Stand mit Tempo in „Zustand“.
- Die Uhr-App baut in Xcode, ist aber noch auf keiner Uhr gelaufen. Wischgesten und das Teilen-Fenster sind
  nur im Browser geprüft.
- Schwellen für „als üblich“ sind Annahmen (`MARGIN` in `insight.ts`).
- **Aufnahme mit dem iPhone:** Datei und Auswertung sind geprüft, aber nur mit künstlichen Ritten. Die Grenze zwischen
  Leichttraben und Galopp am Reiter (`risingMaxHz` in `auswertung/src/gait.ts`) ist eine Annahme. Android fehlt noch.

## Konto, Abgleich, Aufräumen

- `src/sync/merge.ts` führt zusammen (reine Rechnung), `sync.ts` ist ein Durchgang, `server.ts` das Gespräch mit `server/`.
  Der gemeinsame Stand liegt mit in `bibliothek.json`, die Anmeldung in `konto.json`.
- Anmelden mit Apple und die Sperre mit Face ID: `ios/App/App/ApplePlugin.swift`. Im Simulator und im Browser nur nachgebaut.
- Archivierte Ritte verschwinden aus den Listen, zählen für Entwicklung und Vergleich aber weiter.
- Geprüft mit `test/sync.test.ts`, `node e2e/konto.mjs` (zwei Geräte, echter Server) und `node e2e/ordnen.mjs`.
