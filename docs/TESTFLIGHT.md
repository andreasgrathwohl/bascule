# iPhone-App über GitHub und TestFlight

GitHub baut die App auf einem Intel-Mac mit Xcode 26, signiert sie und lädt sie zu TestFlight hoch.
Ein eigener Mac ist dafür nicht nötig. Ablauf: `.github/workflows/testflight.yml`.

## Einmal einrichten

### Bei Apple

1. Dem [Apple Developer Program](https://developer.apple.com/programs/enroll/) beitreten (kostenpflichtig, jährlich).
2. **Team-ID** notieren: [developer.apple.com/account](https://developer.apple.com/account), Abschnitt „Membership“. Zehn Zeichen.
3. **Kennung anlegen:** [Identifiers](https://developer.apple.com/account/resources/identifiers/list), „+“, App IDs, App.
   Bundle ID „Explicit“: `app.bascule.pferd`. Keine Capabilities ankreuzen, Bluetooth braucht keine.
   Die Kennung der Uhr, `app.bascule.pferd.watchkitapp`, soll Xcode beim ersten Hochladen selbst anlegen.
4. **App anlegen:** [App Store Connect](https://appstoreconnect.apple.com/apps), „+“, Neue App. Plattform iOS,
   Sprache Deutsch, Bundle ID von oben, SKU frei (etwa `bascule`). Der Name muss im ganzen App Store
   frei sein. Ist „Bascule“ vergeben, einen anderen nehmen; auf dem iPhone steht weiter „Bascule“.
5. **Schlüssel anlegen:** App Store Connect, Benutzer und Zugriff, Integrationen, Team-Schlüssel.
   Rolle **Admin**, damit Apple das Zertifikat für die Signatur selbst verwalten darf.
   Key-ID und Issuer-ID notieren, die `.p8`-Datei laden. Das geht nur ein einziges Mal.

### Bei GitHub

1. Im Repo unter Settings, Environments die Umgebung `testflight` anlegen.
2. Dort „Deployment branches“ auf „Selected branches“ stellen und nur `main` zulassen.
3. In dieser Umgebung eintragen:

| Art | Name | Inhalt |
|---|---|---|
| Variable | `APPLE_TEAM_ID` | Team-ID |
| Variable | `ASC_KEY_ID` | Key-ID |
| Variable | `ASC_ISSUER_ID` | Issuer-ID |
| Secret | `ASC_KEY_P8` | ganzer Inhalt der `.p8`-Datei, mit der BEGIN- und END-Zeile |

Die drei Variablen sind Kennungen und stehen lesbar in den Protokollen; ohne den Schlüssel nützen sie niemandem.
Der Schlüssel (`ASC_KEY_P8`) muss ein Secret sein. Er darf alles im Apple-Konto. Er gehört nur in diese Umgebung: **nie ins Repo
(es ist öffentlich) und nie in einen Chat.** Bei Verdacht in App Store Connect widerrufen.

## Neue Fassung aufs iPhone

1. GitHub, Actions, „TestFlight“, „Run workflow“, Branch `main`.
2. Warten, bis Apple den Bau verarbeitet hat (App Store Connect, TestFlight).
3. Beim ersten Mal: unter TestFlight eine interne Gruppe anlegen und die eigene Apple-ID hinzufügen.
4. Auf dem iPhone die App „TestFlight“ laden, Einladung annehmen, Bascule installieren.

Ein Bau läuft nach 90 Tagen ab, dann genügt ein neuer. Weitere Tester brauchen einen Zugang in
App Store Connect: Die Fassungen sind nur für interne Tester (`testFlightInternalTestingOnly`).

**Tester aus dem eigenen Team aufnehmen:** `node .github/tester.mjs prüfwert <Adresse>`, dann den Ablauf „Tester aufnehmen“ mit
diesem Prüfwert starten. Die Adresse selbst nie eintragen, Protokolle sind öffentlich.

## Wenn es klemmt

- **„not acquired by Runner“:** GitHub hatte keinen freien Mac. „Re-run failed jobs“.
- **„Cloud signing permission error“:** Der Schlüssel hat nicht die Rolle Admin.
- **Bau-Nummer schon vergeben:** „Run workflow“ neu starten statt den alten Lauf zu wiederholen.
- **Kein Bau in TestFlight, obwohl der Lauf grün ist:** Apple prüft nach dem Hochladen weiter und
  schreibt Mängel per E-Mail an das Konto.
