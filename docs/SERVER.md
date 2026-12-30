# Eigener Server

Das iPhone schickt eine Aufnahme schon beim Reiten an einen kleinen Empfänger (`server/`), alle fünf Sekunden ein Stück.
Er speichert nur. Ohne Netz geht nichts verloren: Das Original bleibt auf dem iPhone, der Rest wird nachgereicht.
Der Empfänger bekommt auch, **wo** geritten wurde. Deshalb zwei Schlüssel: Der im iPhone kann nur senden, nicht lesen.

## Starten

**Dockhand:** Stack aus Git, Repo `bascule`, Branch `main`, Compose path `server/compose.yaml`, Context directory `.`
**Oder auf dem Server:** im Repo `docker compose -f server/compose.yaml up -d --build`

Der Container `bascule` hat keinen Port nach außen, er hängt im Netz des Tunnels (`dockhand_default`, sonst `TUNNEL_NETZ` setzen).
Dann bei Cloudflare unter Zero Trust, Networks, Tunnels den Tunnel des Servers öffnen und einen Public Hostname anlegen:
Service `http://bascule:8080`. **Keine Access-Anmeldung davor**, sonst kommt die App nicht durch; es schützen die Schlüssel.

Beim Start stehen beide Schlüssel im Protokoll (`docker logs bascule`). Sie bleiben gleich, solange das Volume `ritte` bleibt.
Neue Schlüssel: `schluessel.json` im Volume löschen und neu starten.

## In der App

Mehr, Einstellungen, „Eigener Server“: Adresse und Schlüssel zum Senden. „Prüfen und speichern“ sagt gleich, ob es klappt.

## Auslesen

Mit dem Schlüssel zum Lesen als `Authorization: Bearer …`: `GET /ritte` nennt alle Ritte, `GET /ritt/<Kennung>` liefert die Aufnahme,
`?ab=<Byte>` nur das Neue. Prüfen dann mit `auswertung/ritt.mjs`, auch bei einem Ritt, der noch läuft.
