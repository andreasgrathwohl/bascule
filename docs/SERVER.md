# Eigener Server

Ein kleiner Container (`server/`) für Konten, den Abgleich zwischen allen Geräten und die Aufzeichnungen.
Die App funktioniert auch ohne ihn. Ohne Netz geht nichts verloren, es wird später nachgeholt.

## Starten

**Dockhand:** Stack aus Git, Repo `bascule`, Branch `main`, Compose path `server/compose.yaml`, Context directory `.`
**Oder auf dem Server:** im Repo `docker compose -f server/compose.yaml up -d --build`

Umgebung des Stacks: `ADRESSE` = Adresse, unter der die App ihn erreicht (`https://…`), `TUNNEL_NETZ`, falls das Netz des Tunnels
nicht `dockhand_default` heißt. Der Container `bascule` hat keinen Port nach außen. Bei Cloudflare unter Zero Trust, Networks, Tunnels
einen Public Hostname mit Service `http://bascule:8080` anlegen. **Keine Access-Anmeldung davor**, sonst kommt die App nicht durch.

## Das erste Konto

Solange es kein Konto gibt, steht im Protokoll (`docker logs bascule`) eine Einladung wie `https://mein.server.de/ABCDE-FGHJK`.
In der App unter Mehr, Konto, Registrieren eintragen und mit Apple oder E-Mail und Passwort anmelden. Sie gilt einmal.
Alle weiteren lädt man in der App ein („Jemanden einladen“). Ohne Einladung kann sich niemand registrieren.

**Passwort vergessen:** Jemand anders im Stall erzeugt unter Mehr, Konto einen Code. Der Server verschickt keine E-Mails und prüft Adressen nicht.
**Android:** Anmelden mit Apple gibt es dort nicht, nur E-Mail und Passwort.

## Was geteilt wird

Alle Konten eines Servers sind ein Stall: dieselben Pferde, Ereignisse, Ritte, Pläne und Trainings, samt Ort. Jeder darf alles ändern und löschen.
Ändern zwei dasselbe, werden die Änderungen Feld für Feld zusammengeführt; beim selben Feld gilt, was zuerst auf dem Server war.
Gelöscht heißt überall gelöscht, auch die Aufzeichnung. Auswertungen rechnet jedes Gerät selbst. Beispielritte bleiben auf dem Gerät.

## Sicherung

Alles liegt im Volume `ritte`: `bascule.db` (Konten und Stand), `*.bsc` (Aufzeichnungen), `schluessel.json`. Dieses Volume sichern.
Nach dem Einspielen einer älteren Sicherung gleicht jedes Gerät von selbst neu ab.

## Prüfen von Ritten ohne Konto

Der Schlüssel `lesen` aus dem Protokoll darf als `Authorization: Bearer …` nur Aufzeichnungen lesen: `GET /ritte`, `GET /ritt/<Kennung>?ab=<Byte>`.
Auswerten mit `auswertung/ritt.mjs`. Neue Schlüssel: `schluessel.json` löschen und neu starten.
