# Eigener Server

Ein kleiner Container (`server/`) für Konten, den Abgleich zwischen allen Geräten und die Aufzeichnungen.
Die App funktioniert auch ohne ihn. Ohne Netz geht nichts verloren, es wird später nachgeholt.

## Starten

**Dockhand:** Stack aus Git, Repo `bascule`, Branch `main`, Compose path `server/compose.yaml`, Context directory `.`, Build on deploy an
**Oder auf dem Server:** im Repo `docker compose -f server/compose.yaml up -d --build`

Umgebung des Stacks: `ADRESSE` = Adresse, unter der die App ihn erreicht (`https://…`), `BASCULE_PORT`, falls 8097 belegt ist.
Der Port gilt nur auf dem Server selbst, nicht im Heimnetz. Bei Cloudflare unter Zero Trust, Networks, Tunnels beim Tunnel, der im
Netz des Servers läuft (`network_mode: host`), einen Public Hostname mit Service `http://localhost:8097` anlegen. **Keine Access-Anmeldung davor**, sonst kommt die App nicht durch.

## Das erste Konto

Solange es kein Konto gibt, steht im Protokoll (`docker logs bascule`) eine Einladung wie `https://mein.server.de/ABCDE-FGHJK`.
In der App gleich beim Öffnen Registrieren wählen (später unter Mehr, Konto), eintragen und mit Apple oder E-Mail und Passwort anmelden. Sie gilt einmal.
Dieses Konto verwaltet den Server: Nur es kann andere einladen. Ohne Einladung kann sich niemand registrieren.

**Passwort vergessen:** Das verwaltende Konto erzeugt unter Mehr, Konto einen Code. Hat es selbst sein Passwort vergessen:
`docker exec bascule node server.mjs passwort <E-Mail>`. Der Server verschickt keine E-Mails und prüft Adressen nicht.
**Android:** Anmelden mit Apple gibt es dort nicht, nur E-Mail und Passwort.

## Was abgeglichen wird

Jedes Konto hat eigene Pferde, Ereignisse, Ritte, Pläne und Trainings, gleich auf allen Geräten, an denen es angemeldet ist.
Andere Konten sehen davon nichts; wer den Server betreibt, kommt an die Dateien. Ändern zwei Geräte dasselbe, wird Feld für Feld
zusammengeführt; beim selben Feld gilt, was zuerst auf dem Server war. Gelöscht heißt überall gelöscht, auch die Aufzeichnung.
Auswertungen rechnet jedes Gerät selbst. Beispielritte bleiben auf dem Gerät.

## Sicherung

Alles liegt im Volume `ritte`: `bascule.db` (Konten und Stand), je Konto ein Ordner mit `*.bsc` (Aufzeichnungen), `schluessel.json`. Dieses Volume sichern.
Nach dem Einspielen einer älteren Sicherung gleicht jedes Gerät von selbst neu ab.

## Prüfen von Ritten ohne Konto

Der Schlüssel `lesen` aus dem Protokoll darf als `Authorization: Bearer …` alle Aufzeichnungen lesen, sonst nichts: `GET /ritte`, `GET /ritt/<Kennung>?konto=<Konto>&ab=<Byte>`.
Auswerten mit `auswertung/ritt.mjs`. Neue Schlüssel: `schluessel.json` löschen und neu starten.
