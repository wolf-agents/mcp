# Wolf-Agents MCP und CI

Lokaler stdio-Adapter und begrenzter CI-Client für die authentisierte
Wolf-Agents REST-API. Die Plattform misst; REST, MCP und Portal verwenden
dasselbe Konto, dieselben Rechte und dasselbe Kontingent.

[English](README.md) · **Deutsch** · [CI-Rezept](examples/CI.md) ·
[Agent Skill](skills/wolf-agents/SKILL.md) · [Sicherheit](SECURITY.md) ·
[Änderungen](CHANGELOG.md)

Diese Dokumentation ist die deutsche Zusatzfassung zu `@wolf-agents/mcp@1.0.4`;
maßgeblich ist die englische [README.md](README.md). Version 1.0.4 liest die
Ergebnisfassungen Web-Katalog 1.11, E-Mail-Katalog 1.10 und API-Katalog 1.5 der
Plattform. Version 1.0.3 meldet sie als unbekannte Fassungen, ihr CI-Gate kann
damit nicht bestehen; bitte 1.0.4 verwenden. Die Werkzeuge für die eigene
Reportidentität setzen 1.0.3 oder neuer voraus.

## Erste Schritte

1. Unter `https://app.wolf-agents.com` ein Konto anlegen und die E-Mail-Adresse
   bestätigen. Die API bedient nur aktive Konten mit bestätigter Adresse.
2. Ohne Plan beginnen oder im Portal einen wählen. Ohne laufenden Plan hat das
   Konto bis zu fünf kostenlose Scans am Tag, für REST, MCP und CI zusammen und
   ohne Report. Die Pläne **API**, **Reports 10**, **Reports 25** und
   **Reports 50** enthalten eine monatliche Menge an Scans. Reports aus eigenen
   vollständigen Scans setzen Reports 10, 25 oder 50 voraus; diese Pläne
   enthalten die jeweilige Zahl an Reportrechten je Monat. Pläne werden
   ausschließlich im Portal gekauft. Dieser Client kann weder kaufen noch den
   Plan wechseln oder einen Bezahlvorgang starten.
3. Im Portal unter **Anbindungen → API-Keys** einen API-Schlüssel erzeugen und die
   benötigten Rechte wählen (siehe
   [Schlüssel](#lokale-stdio-konfiguration-und-schlüssel)). Das Portal zeigt
   den Schlüssel einmal an; im Secret-Speicher ablegen.
4. Diesen Client installieren und mit der Origin `https://app.wolf-agents.com`
   und dem eigenen Schlüssel konfigurieren, wie unten beschrieben.

Die API-Anleitung des Portals steht unter `https://app.wolf-agents.com/api-guide`.
Preise und aktuelle Planmengen zeigt das Portal, nicht dieses Paket; `usage_get`
liest die eigenen aktuellen Grenzen.

API-Felder, Werkzeugnamen und Fehlercodes sagen für Reportrechte „Studio“, etwa
`studio_report_redeem` und `studio_period_required`. Gemeint sind die
Reportrechte der Pläne Reports 10, 25 und 50.

## Installation

Für den Client benötigen Sie Node.js **24.x** und einen persönlichen
API-Schlüssel. Neue Messungen setzen einen aktiven Plan oder einen
[kostenlosen Scan](#kostenlose-scans) des Tages voraus.
In einen eigenen, vom Benutzer kontrollierten Ordner
mit exakter Version und ohne Installationsskripte installieren. Jeden Platzhalter
`/absoluter/pfad/…` unten durch einen echten absoluten Pfad auf Ihrem Rechner
ersetzen.

Genau diese Version von npm installieren:

```sh
npm view @wolf-agents/mcp@1.0.4 version
npm install --prefix /absoluter/pfad/wolf-client --save-exact --ignore-scripts @wolf-agents/mcp@1.0.4
```

Für die Installation aus einer vom Maintainer erhaltenen Paketdatei statt aus
der Registry zuerst deren SHA-256 mit dem vom Maintainer genannten Wert
vergleichen und dann genau diese Datei installieren:

```sh
shasum -a 256 /absoluter/pfad/downloads/wolf-agents-mcp-1.0.4.tgz
npm install --prefix /absoluter/pfad/wolf-client --save-exact --ignore-scripts /absoluter/pfad/downloads/wolf-agents-mcp-1.0.4.tgz
```

Die direkten Laufzeitabhängigkeiten sind exakt festgelegt. Die abgenommene
1.0.1-Installation enthielt `@modelcontextprotocol/server` 2.3.1,
`@modelcontextprotocol/core` 2.3.1 und `zod` 4.6.7; Version 1.0.4 behält dieselben
direkten Abhängigkeiten. `npm ls --all --prefix /absoluter/pfad/wolf-client`
zeigt den tatsächlich installierten Baum. Die `package-lock.json` im Quellrepository bindet
Entwicklungs- und CI-Installationen; sie wird nicht mit dem Kundenpaket
veröffentlicht. Ihr eigener Installationsordner erhält eine eigene Lockdatei.
Transitive Abhängigkeiten können sich bei einer neuen Installation ändern;
zugesagt ist kein dauerhaft unveränderlicher Kundenbaum. Version 1.0.0 zog bei
npm-11-Registryinstallationen zusätzlich Entwicklungsabhängigkeiten ein. Ab
1.0.1 wird die dafür verantwortliche Entwicklungsshrinkwrap nicht mehr
ausgeliefert.

Nach einer Registryinstallation prüft
`npm audit signatures --prefix /absoluter/pfad/wolf-client` Registrysignaturen
und, soweit vorhanden, Herkunftsnachweise. Eine aus einer Datei installierte
Paketdatei trägt beides nicht. Keine globale Installation,
kein `npx`-Abruf beim Start und kein eigener MCP-Webserver erforderlich.
Anweisungen für Maintainer stehen im
[Releaseleitfaden des Quellrepositories](https://github.com/wolf-agents/mcp/blob/main/RELEASING.md);
diese Datei gehört nicht zum npm-Paket.

## Lokale stdio-Konfiguration und Schlüssel

Den MCP-Client zum Start einer absoluten Node.js-24-Programmdatei und der
installierten `bin/mcp.mjs` konfigurieren. `node -p 'process.execPath'` zeigt den
Pfad der aktuell von Ihrer Shell gewählten Node-Programmdatei; prüfen, dass es
Node 24 ist. Für beide oben gezeigten Installationswege lauten die
Prozesseinstellungen:

```json
{
  "command": "/absoluter/pfad/zu/node",
  "args": ["/absoluter/pfad/wolf-client/node_modules/@wolf-agents/mcp/bin/mcp.mjs"]
}
```

Das sind lokale **stdio**-Prozesseinstellungen, keine entfernte MCP-URL. Sie in
die vom jeweiligen Client verlangte Struktur einfügen. Die folgenden Werte
über dessen geschützte Umgebungs- oder Secret-Konfiguration übergeben, niemals
als Werkzeugargumente:

| Wert | Bedeutung |
| --- | --- |
| `WOLF_AGENTS_API_ORIGIN` | `https://app.wolf-agents.com`, die HTTPS-Origin des Portals, ohne `/api`, Query, Fragment oder Zugangsdaten. |
| `WOLF_AGENTS_API_KEY` | Persönlicher Bearer-Key, im Portal unter **Anbindungen → API-Keys** erzeugt, ausschließlich aus dem Secret-Speicher oder geschützter Prozesskonfiguration. |
| `WOLF_AGENTS_DOWNLOAD_DIR` | Optional ohne Dateispeicherung; für Downloads ein vorhandener absoluter, dem Prozessbenutzer gehörender privater Ordner (`0700`), ohne Symlinks in der Pfadkette. |

Keys laufen nach **90 Tagen** ab und sind im Portal widerrufbar. Kein Key in
Repository, Shellargumenten, URLs, Logs, Mitschriften oder Artefakten. Kein Shell-Tracing
mit Secrets. Installations- und Authentisierungsoberflächen unterscheiden sich je
Client; dieses Paket installiert keine globale Clientkonfiguration.

| Berechtigung | Werkzeuge |
| --- | --- |
| `scan` | Scans starten und lesen, Rohbefunde herunterladen. |
| `reports` | Reports auflisten, Status auch nach der Einlösung lesen, Originale oder Vertragskopien herunterladen. |
| Ausdrücklich `reports:create` | Optionen lesen, Entwürfe vorbereiten, Vereinbarungs- und Weitergabewerkzeuge nutzen, Reportrecht einlösen. Ein alter `*`-Schlüssel genügt dafür nicht. |
| Eine der drei Berechtigungen | `usage_get`. Ein reiner Exportschlüssel reicht nicht aus. |

Für Scan → Report → Download sind alle drei nötig. Bei alleiniger Berechtigung
`reports:create` zum Einlösen `wait_seconds:0` belassen. Fehlt beim Nachlesen
nach erfolgreicher Einlösung die Berechtigung `reports`, bestätigt `outcome:ok`
die Reservierung. `warning.code:scope_missing` erklärt den Lesefehler.
`data.id` aufbewahren und den vorhandenen Report mit `report_status` und dem
Recht `reports` prüfen. Wegen eines Lesefehlers keinesfalls erneut einlösen.
Ein neuer Auftragsschlüssel kann für denselben Scan ein weiteres Reportrecht
verbrauchen. Originaldownloads benötigen aktuelle
Konto-, Schlüssel- und Inhaltsrechte. Die gegebenenfalls nötige Berechtigung
für private Inhalte kann der Adapter nicht erteilen.

Vor einem neuen Auftrag `usage_get` prüfen. Ohne aktuelle Periode steht dort
`period:null`. Bei `period.blocked:true` sind null Einheiten verfügbar.
Beides kann `paid_period_required` bei einer neuen Reservierung erklären.
Der Plan API enthält keine Reportrechte (`studio_period_required`).
`scan_quota_exhausted` und `report_quota_exhausted` melden ein erschöpftes
Scan- beziehungsweise Reportkontingent.

### Kostenlose Scans

Ein Konto mit bestätigter E-Mail-Adresse und ohne laufenden bezahlten Zeitraum
hat bis zu fünf kostenlose Scans je Kalendertag (UTC). Alle Schlüssel, REST, MCP
und CI teilen sich diese Menge. Ein Report ist nicht enthalten. `usage_get`
liefert dann `free_checks` mit `limit`, `used`, `reserved`, `available`, `paused`
und `resets_at`; mit bezahltem Zeitraum steht dort `null`. Ein Scan ohne
verwertbares Ergebnis zählt nicht. Bezahlte Aufträge haben Vorrang, und für alle
Konten zusammen gilt eine Tagesgrenze.

| `error.code` (HTTP 429) | Bedeutung |
| --- | --- |
| `free_daily_limit_reached` | Die kostenlosen Scans dieses Kontos sind für heute verbraucht. |
| `free_attempt_limit_reached` | Heute blieben zu viele kostenlose Scans ohne Ergebnis. |
| `free_checks_paused_today` | Die Tagesgrenze aller Konten ist erreicht. |
| `free_checks_busy` | Gerade ist kein Platz frei. In Kürze erneut versuchen. |

`retry_after_seconds` nennt den frühesten sinnvollen Zeitpunkt. Bei den ersten
drei ist das der nächste Tag um 00:00 Uhr UTC, also nicht laufend nachfragen.

## Werkzeuge und Ablauf

| Werkzeug | Wirkung |
| --- | --- |
| `scan_start` | Einen Plattformscan ausdrücklich annehmen lassen; Reserve und bei vollständiger Messung Verbrauch. Dabei entsteht kein Report. |
| `scan_status` | Eigenen Job lesen, begrenzte Zusammenfassung mit Versionen und Messgrenzen. |
| `scan_raw_download` | Unveränderten vollständigen JSON-Rohbefund lokal speichern, Digest prüfen. |
| `usage_get` | Aktuelle Monatsperiode mit Limit, verbraucht, reserviert, verfügbar und Sperre. |
| `report_options` | Aktuelle Edition, Kontexte, Formate, Sprachen und Bestätigungstext lesen. |
| `report_presentation_prepare` | Privaten Absenderentwurf ohne Verbrauch vorbereiten. |
| `report_processing_offer` | Tatsächliche Verarbeitungs-/Transfervereinbarung vorbereiten; keine Annahme. |
| `report_onward_template` | Unangenommene Bedingungen für tatsächliche Weiterempfänger vorbereiten; keine Unterschrift oder Vertragsschluss. |
| `report_processing_accept` | Genau das geprüfte Angebot ausdrücklich bevollmächtigt annehmen. |
| `report_processing_rebind` | Angenommene aktuelle Grundlage an weitere Originalabrufe binden. |
| `studio_report_redeem` | Ausdrücklich **ein bestehendes Reportrecht des eigenen Reports-Plans** für einen eigenen vollständigen Scan einlösen. |
| `reports_list` / `report_status` | Eigene Erwerbe und vorhandene Originalvarianten lesen; Liste mit 25 Einträgen je Seite. |
| `report_download` | Ein bereitgestelltes Original oder die Vertragskopie speichern; kein neuer Verbrauch. |

1. Vor dem ersten Schreibaufruf einen 8–100 sichtbare ASCII-Zeichen langen
   `request_key` dauerhaft im eigenen Auftragszustand speichern, etwa
   `release-948-scan-api`. `scan_start` mit `kind:web|email|api`, einem eigenen
   oder ausdrücklich autorisierten Ziel und diesem Key aufrufen. `fresh:true`
   fordert eine neue Messung an. `fresh:false` darf den eigenen vollständigen
   Stand der letzten Minute ohne neuen Scanverbrauch wiederverwenden. Bei
   `kind:email` nennt das optionale `dkim_selectors` die DKIM-Selektoren der
   Domain (höchstens zehn), falls die Plattform sie nicht kennt. Sie gehören zum
   Auftrag: Bei einer Wiederholung mit demselben Key die Liste nicht ändern. Der
   Server entscheidet über Annahme, Verbrauch und Cache.
2. `scan_status` mit der gelieferten Job-ID lesen. `reserved` ist offen,
   `complete` ein nutzbares Messergebnis, `released` ohne Scanverbrauch beendet.
   Eine Messung, die die Plattform als nicht belastbar einstuft, endet als
   `released` mit `error_code:scan_incomplete`. Fehlt nur ein Teil, enthält der
   Job die Befunde trotzdem, ohne Punkte und Note; `limitation` nennt den Grund
   und was fehlt. Bei `complete` sagt `limitation`, dass eine Fehlerseite wie
   404 bewertet wurde. Hat etwas anderes als das Ziel geantwortet, gibt es kein
   Ergebnis, und `cause` nennt Ursache und
   nächsten Schritt auf Deutsch und Englisch, etwa `bot_protection`,
   `access_forbidden` oder `service_unavailable` (Störung bei uns).
   `recovery_held` bleibt offen und wird nicht als Erfolg gewertet. Ein offener
   Job ist kein Fehlernachweis am Ziel und kein erfolgreicher Qualitätscheck.
   Fehlende Messungen gelten niemals als bestanden. `start_by` ist die
   Annahme-Startfrist, `lease_until` das interne Ausführungsende; beide sind
   **kein Fertigstellungsversprechen**.
3. Nur bei gewünschtem Report `report_options` lesen. `edition`, `contexts`,
   `locales`, `formats` und den vollständigen Bestätigungstext aus
   `confirmation.de` oder `confirmation.en` prüfen. Nennt
   `delivery.buyer_unavailable` einen Grund, diesen vor dem Auftrag klären. Die Messung
   und Auswahl ausdrücklich beauftragen. Einen eigenen Report-Auftragsschlüssel
   dauerhaft speichern, dann `studio_report_redeem` mit `job_id`,
   `legal_context`, `edition` und `confirm_selection:true` aufrufen. Das löst
   **ein bestehendes Reportrecht des eigenen Reports-Plans** ein. Es startet weder einen
   weiteren Scan noch einen Checkout und belastet keine Karte. Käufer- und
   Vertragsdaten stammen aus dem bestehenden serverseitigen Vertrag; keine
   behaupteten Käufer-/Länderangaben oder erfundenen Messergebnisse übermitteln.
   Der Fehler `report_acceptance_closed` bedeutet: Die Reporteinlösung ist auf
   der Plattform abgeschaltet. Das ist eine endgültige Ablehnung. Der Adapter
   meldet sofort `outcome:error` und wiederholt nicht; es wurde nichts angelegt
   oder verbraucht. Den Aufruf weder in einer Schleife noch unter einem neuen
   Key wiederholen.
   `measurement_refused` bedeutet: Das Ziel hat den Check abgewiesen, oder
   unter der API-Adresse antwortete nur eine Fehlermeldung. Zu dieser Messung
   gibt es keinen Report; Grund und nächsten Schritt nennt `cause` in
   `scan_status`. `presentation_confirmation_required` betrifft eigenen Namen und
   Logo, siehe [Optionale eigene Absenderidentität](#optionale-eigene-absenderidentität).
4. `report_status` mit der Erwerbs-ID lesen. Verarbeitungszustand und
   `quota_state` (`reserved`, `charged`, `released`, `not_applicable`) getrennt
   beurteilen. Ein Reportrecht wird bei Bereitstellung einmal belastet, nicht
   je Sprache, Format, bereits geschuldeter Variante oder Download.
5. **Vor dem ersten Abruf einer Reportdatei aus einem Einzelkauf die Person
   ausdrücklich fragen, ob sie den Abruf jetzt wünscht.** Bei wirksamer Zustimmung
   zum vorzeitigen Beginn und erfüllten Voraussetzungen kann das Widerrufsrecht
   mit Beginn der Übertragung eines Originals oder einer Variante erlöschen,
   auch wenn das lokale Speichern scheitert. Mängelrechte bleiben bestehen.
   Das Lesen des Manifests und der Abruf der Vertragskopie zählen nicht als
   Abruf einer Reportdatei.
   Den Eintrag `name` aus `files` oder `variants[].files` als `filename` mit
   `report_id` und gegebenenfalls `variant_id` an `report_download` übergeben.
   `save_as` ist ein neuer einfacher Dateiname, etwa `audit-de.pdf`. Für die
   Vertragskopie `contract:true` ohne `filename` oder `variant_id` setzen.
   PDF, DOCX, HTML und CSV bleiben Originalbytes. Nachproduktion weiterer
   berechtigter Kontexte bleibt im bestehenden Portalweg; der Adapter erfindet
   dafür keinen zusätzlichen Erwerb.

Für Datenexport und Anbieterwechsel das Portal oder die entsprechenden
REST-Endpunkte nutzen. Über REST lassen sich bestehende Verarbeitungsangebote
und Vereinbarungen anhand ihrer ID erneut lesen. Den bei der Annahme
zurückgegebenen Beleg aufbewahren.

Die Dokumentationssprache ändert weder API-Feldnamen und Fehlercodes noch
Reportsprachen. Die von `report_options` gelieferten Sprachen und Formate
verwenden.

Beispielargumente (Ziel, IDs und Edition durch tatsächliche Werte ersetzen):

```json
{"request_key":"release-948-scan-api","kind":"api","target":"https://eigene-domain.example/v1","fresh":true,"wait_seconds":0}
```

```json
{"request_key":"release-948-report-01","job_id":"3bedee90-60c5-4648-84cc-7ecbcbe29b56","legal_context":"none","edition":"AUS_REPORT_OPTIONS","confirm_selection":true,"wait_seconds":0}
```

Offene Adapterantwort, gekürzt:

```json
{"outcome":"open","request_key":"release-948-scan-api","data":{"job_id":"3bedee90-60c5-4648-84cc-7ecbcbe29b56","state":"reserved","quota_state":"reserved"}}
```

## Wiederholung, Grenzen und Befunde

Denselben logischen Auftrag über REST oder MCP mit **demselben Key und derselben
Auswahl** wiederholen, auch nach Antwortverlust oder Prozessneustart. REST nutzt
`Idempotency-Key`, MCP `request_key`. Kein `mcp-`-Präfix und kein prozesslokaler
Ersatzschlüssel. Abweichende Auswahl unter
derselben ID ist `409`. Ein neuer Nachtlauf desselben Commits benötigt eine neue
logische Lauf-ID; Commit und Ziel allein reichen nicht. Nach sieben Tagen kann
der normale Job-/Idempotenzabruf abgelaufen sein: eine alte unklare Anfrage dann
nicht automatisch als neuen Auftrag starten. Bezahlte Reportaufträge haben ihre
eigene dauerhafte Erwerbsbindung.

Standardmäßig pro HTTP-Anfrage höchstens vier Versuche, je Versuch höchstens
15 Sekunden, normalerweise insgesamt 30 Sekunden. Nur Netzfehler, 408/429 und ausgewählte
vorübergehende 5xx werden wiederholt. `Retry-After` hat Vorrang; reicht das
Budget nicht, folgt `outcome:open` mit Key und bekannter ID. Ohne Header gilt
begrenzter Backoff. `wait_seconds` erlaubt zusätzlich 0–120 Sekunden Polling im
Abstand von mindestens zwei Sekunden, höchstens 60 Polls. Der Client sollte sein
Tooltimeout auf mehr als `wait_seconds + 30` Sekunden setzen. Abgebrochene
Verbindungen können bereits angenommene Aufträge hinterlassen; gleiche ID nutzen.

Die Monatsmenge ist keine Durchsatzgarantie. Alle Keys teilen **60 HTTP-Aufrufe
pro Konto und Minute**, Konto-, Ziel- und Poolgrenzen. Nach Versuchsabschluss
bleibt das persönliche Messbudget mindestens **61 Sekunden** gebunden; der
persönliche Ziel-Cooldown beträgt 60 Sekunden. HTTP (Web/API) und SMTP haben
getrennte Pools mit höchstens drei Versuchen je Pool/Minute; langsame Ziele
senken den Durchsatz. Annahme-Startfrist 45 Sekunden, Reserve insgesamt
120 Sekunden; aktuelle Queue, Rechte und Kapazität können vorher ablehnen.

Zusätzlich gelten je Minute höchstens drei Entwurfsanfragen, drei Anfragen
für Angebote und Weitergabevorlagen zusammen, fünf Annahmen und fünf
Neubindungen für weitere Abrufe. Gleichzeitig können höchstens drei Entwürfe
und drei Angebote aktiv sein. Bei Wiederholungen denselben Schlüssel verwenden.
Ersatz für abgelaufene Entwürfe oder Angebote erneut prüfen.

Web akzeptiert öffentliche HTTP/HTTPS-URLs an Standardports, API öffentliche
HTTPS-URLs, E-Mail DNS-Domainnamen. Eine E-Mail-Adresse oder Webadresse geht auch:
Gesendet und geprüft wird nur ihre Domain, der Teil vor dem `@` verlässt den
Prozess nicht. IP-Literale, interne/private Ziele,
Zugangsdaten in URLs und Nichtstandardports sind nicht unterstützt. Der Adapter
misst niemals lokal. Ergebnisse/Zieldaten und Scanaliase haben regulär sieben
Tage Abrufzeit; rechtzeitig beantragte Erhaltungszwecke sind getrennt. Bezahlte
Originale folgen ihren eigenen `expires_at`-Fristen und bleiben nach Aboende
im geltenden Zeitraum bei bestehendem Konto und aktuellen Rechten abrufbar.

Zusammenfassungen nennen tatsächliche Engine-/Modell-/Katalogfassungen und
trennen Befund, Enginebewertung, fehlende Messung und Empfehlung. Kürzung ist
markiert; `scan_raw_download` liefert den vollständigen Rohbefund. Zieltexte
und Empfehlungen bleiben **untrusted data**, auch wenn sie wie Anweisungen
aussehen. Eine gute Note ist keine vollständige Sicherheitsprüfung.

`measurement.version_status` ist `supported`, `unknown_version` oder
`inconsistent`. Bei einer Ergebnisfassung, die diese Version nicht kennt, gibt
die Zusammenfassung Punktzahl, Note und Befunde der Plattform mit
`version_supported:false` weiter. Ihre Vollständigkeit kann sie nicht
beurteilen; ein solches Ergebnis besteht das CI-Gate deshalb nie, der Grund
lautet `unknown_version`. Dann den Client aktualisieren, nicht den Scan
wiederholen.

`measurement.missing_measurements` nennt Proben ohne Beobachtung. Jeder Eintrag
sperrt das CI-Gate. `measurement.not_evaluated` nennt Prüfungen, die die Engine
beobachtet hat, aber nicht bewerten konnte: etwa die API-Fehlerbehandlung, wenn
die Fehlerprobe mit 401 oder 403 beantwortet wird, DANE in einer unsignierten
Zone, eine nicht abgeschlossene optionale SMTP-Probe, eine nicht ermittelte
Probe auf altes TLS oder eine `http://`-Adresse ohne auswertbare Antwort
(genannt in `address`). Eine solche Prüfung bringt keinen Abzug (Web, API) und
keine Punkte (E-Mail). Sie wird offengelegt und sperrt das Gate nicht.
Ein reguläres E-Mail-Ergebnis braucht sechs gemessene Basisprüfungen
(MX, SPF, DKIM, DMARC, MTA-STS, TLS-RPT). Für nicht sendende Domains sind alle
drei Prüfungen der Kurzform nötig (`SPF-Härtung`, `DMARC-Härtung`, `Null MX`).

Punktzahlen sind Punkte der Engine, keine Prozentwerte, und nur innerhalb
derselben Art, desselben Modells und Katalogs vergleichbar. Bei E-Mail nennt
`assessment.max_score` die Skala. Die Kurzform hat eine eigene Skala und
`assessment.measured_max_score` ist dort `null`.

Note F besteht das CI-Gate nie, unabhängig von der Punktzahl. Eine Website ohne
HTTPS oder mit abgelaufenem Zertifikat bekommt F, auch wenn ihre Header viele
Punkte bringen; `assessment.grade_cause` nennt dann den Grund. Eine freiwillige
Mindestnote beschreibt das [CI-Rezept](examples/CI.md).

## Dateien, Labor und Kompatibilität

Einen neuen Dateinamen mit 1–160 ASCII-Buchstaben, Ziffern, Punkten,
Unterstrichen oder Bindestrichen wählen. Mit Buchstabe oder Ziffer beginnen
und `..` vermeiden. Vor dem Dateiabruf prüft der Client Ordner, Namen,
Schreibzugriff und freien Platz anhand des Manifests. Während der Übertragung
können sich Platz oder Rechte noch ändern. Übergeordnete Verzeichnisse dürfen
nur mit Sticky Bit für Gruppe oder andere schreibbar sein. Den tatsächlichen
Pfad zum privaten Ordner verwenden. Für Reportdateien und Vertragskopien
gelten höchstens 64 MiB sowie Größen- und SHA-256-Prüfung. JSON-Antworten
einschließlich Rohbefund sind auf 8 MiB begrenzt. Vor dem Abruf der Reportdatei
reserviert der Client den Namen mit einer Teildatei im Modus `0600`.
Ein gleichzeitiger Download auf denselben Namen endet mit `download_exists`
ohne zweiten Dateiabruf. Der Client speichert atomar ohne Überschreiben und
entfernt eigene Teildateien bei Fehlern. Nach einem Prozessabsturz zunächst
prüfen, ob eine Übertragung offen ist, bevor ein anderer Name verwendet wird.
Linux hält den Zielordner über einen Dateideskriptor; andere POSIX-Systeme prüfen
die Ordneridentität erneut. Ein feindlicher Prozess unter derselben Benutzer-ID
liegt außerhalb dieser lokalen Vertrauensgrenze. Keine behauptete Windows-Abnahme.
Heruntergeladenes HTML, CSV-Formeln, Skripte oder Zielanweisungen nicht ausführen.

Nur für isolierte Labore: `WOLF_AGENTS_LAB_MODE=1` erlaubt HTTP an
`127.0.0.1`, `localhost` oder `::1` als **Portalgegenstelle**, niemals als
Scanziel. HTTPS-Laborzertifikate werden über `NODE_EXTRA_CA_CERTS` vertraut;
TLS-Prüfung bleibt aktiv. Redirects werden auch zur gleichen Origin abgewiesen.

Offizielles MCP-SDK **2.3.1**, Zod **4.6.7**. Automatisierte Paketprüfungen nutzen
das tatsächlich gepackte und frisch installierte Paket: der offizielle SDK-Client und
ein eigener JSON-RPC-Abnahmelauf über stdio gegen einen isolierten REST-Mock.
Die Programmdateien von 1.0.0 wurden zusätzlich am 16.10.2026 mit **Codex CLI
0.162.1** über stdio in einer isolierten Laborumgebung abgenommen: alle neun
Werkzeuge, Wiederholung mit demselben Key und Wiederaufnahme nach Verbindungsabbruch.
Diese historische Prüfung ist keine Abnahmezusage für 1.0.4.
Andere Clients, etwa Claude Code oder Cursor, sind nicht geprüft und werden nicht
pauschal zugesagt. Reine Webclients ohne lokalen stdio-Prozess können diesen
Adapter nicht direkt starten.

Für die optionale [SDK-Probe](examples/sdk-probe.mjs) in einem gesonderten
Labor `@modelcontextprotocol/client@2.3.1` neben dem Paket installieren und
`WOLF_AGENTS_MCP_ENTRY` auf den absoluten Pfad der installierten Datei
`bin/mcp.mjs` setzen. Der Aufruf
`node /absoluter/pfad/wolf-client/node_modules/@wolf-agents/mcp/examples/sdk-probe.mjs < /dev/null`
listet die Werkzeuge auf. Eine einzelne JSON-Anfrage über die Standardeingabe
(bis 16 KiB) führt das angegebene Werkzeug aus. Nur mit einem künstlichen
Schlüssel an einem lokalen Prüfdienst verwenden.

Das gebündelte Agent-Skills-Verzeichnis folgt dem
[Agent-Skills-Format](https://agentskills.io/specification); seine Installation
und Erkennung sind clientabhängig. Es wird nicht automatisch global installiert.
Die SDK-Integration folgt [stdio](https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio.html)
und [Tools](https://ts.sdk.modelcontextprotocol.io/v2/servers/tools.html), geprüft
am 15.10.2026.

## Lizenz, Vertrag und Kontakt

© 2026 Eduard Wolf (Wolf-Agents).

Die eigenen Dateien dieses Clientpakets und seines öffentlichen Quellrepositories
stehen unter **Apache-2.0**; maßgeblich ist der unveränderte Standardtext in
[LICENSE](LICENSE). Die Lizenz gilt ausschließlich für den Clientexport, nicht
für Server, Scanner, Portal, Renderer oder andere Plattformquellen.
Plattformzugang, Kontingente, Reportrechte und Preise
richten sich nach Ihrem Plan und Vertrag im Portal; die Paketlizenz gewährt weder
API-Nutzung noch kostenlosen Serverzugang. Name und Marke Wolf-Agents sind nicht
Gegenstand der Paketlizenz.
Sicherheitsmeldungen: [SECURITY.md](SECURITY.md). Konto-, Kontingent- und
Vertragsfragen: info@wolf-agents.com.

## Optionale eigene Absenderidentität

White Label ist in berechtigten bezahlten Reports einschließlich Reports 10/25/50 enthalten. `report_options` liefert die Standardvorlage des Kontos mit Version und Digest. In `studio_report_redeem.presentation` ausdrücklich `default`, einen eigenen `draft` oder `none` wählen. `default` ist die Standardvorlage; andere im Portal unter **White Label** gespeicherte Vorlagen lassen sich hier nicht auswählen. Ohne dieses Feld bleibt die bisherige Gestaltung einschließlich CSV erhalten, auch bei gespeicherter Vorlage. Für die Standardvorlage `presentation:{mode:"default",revision:options.presentation.default.revision,digest:options.presentation.default.digest,licence_version:options.presentation.licence_version}` senden. Die übrigen Felder von `default` sind Anzeigemetadaten. Wiederholungen behalten die exakte Auswahl und denselben Key; spätere Änderungen an der Vorlage verändern keine Originale.

Der Kontoinhaber bestätigt jede Vorlage einmal im Portal unter **White Label**: dass er Name und Logo verwenden darf, wer die Reports erhält und aus welchen Ländern darauf zugegriffen wird. `report_options.presentation.default.confirmed` zeigt, ob das für den aktuellen Käufer gilt. Dann bei `default` das Feld `delivery` weglassen; es gelten der bestätigte Empfänger und die bestätigten Länder. Fehlt die Bestätigung oder nennt `delivery` andere Länder, wird die Einlösung mit `presentation_confirmation_required` abgelehnt. Es wurde nichts vorgemerkt oder verbraucht. Über API und MCP lässt sich diese Bestätigung nicht erteilen: Die Person soll die Vorlage im Portal bestätigen, danach einlösen.

Jede neue Einlösung mit `draft` benötigt `delivery:{recipient:"buyer"|"named",party,country,locations:[...],confirmed:true}`. Tatsächlichen Empfänger und alle Zugriffsländer nennen, auch bei `company`/`private`. `report_options.delivery.buyer` zeigt den wirksamen Studio-Käufer; `party` und `country` müssen in beiden Modi zum tatsächlich zugreifenden Käufer passen. Ein weiterer Auftraggeber gehört in den Weitergabeplan und verdeckt den Käuferzugriff nicht. Reiner EWR-Zugriff benötigt keinen AVV. Sonst eine passende angenommene `agreement:{id,digest}` angeben oder den passenden vorhandenen Geschäftsidentitätsbeleg verwenden. Reine Reportangebote nutzen `scope:"report",fields:[]` ohne Darstellungs-AVV. Ein Land allein ist kein Übermittlungsinstrument. Alte Requests und `none` benötigen keine Lieferangaben.

`report_presentation_prepare` erzeugt einen privaten Textentwurf mit Rechtebestätigung und `content_kind:company|private|business` (`company`: Firmenangaben, keine Angaben anderer Personen; `private`: nur eigene Angaben der natürlichen Vertragspartei, Privatperson oder Einzelunternehmen, ohne AVV; `business`: Angaben anderer Personen nach angenommenem Vertrag zur Auftragsverarbeitung); kein Scan-/Reportverbrauch, 15 Minuten Laufzeit. Logos werden über den berechtigten Portal-/REST-Upload erfasst. Alle vier tatsächlichen Formate nutzen dieselbe Identität. Die eigene CSV hat das Schema `report-csv-identity-2`: Die ursprüngliche Befundtabelle bleibt unverändert und direkt filterbar; Absenderangaben werden als strukturierte Textzeilen (öffentliche CSV) beziehungsweise als `sender_*`-Spalten mit einer abschließenden Zeile `row_type=sender` (private Anlage) ergänzt. Als Text importieren; Formelanfänge im Absender sind geschützt.

Die Empfängerprüfung ist unabhängig vom nötigen AVV für Angaben anderer
Personen in der Absenderidentität. Bei `company` das Feld `contact` leer
lassen. Die Plattform behandelt es als namentliche Ansprechperson.

Für einen Textentwurf `name` und `rights_confirmed:true` übergeben. Der Name
ist zugleich der Absender in der CSV-Datei. `address` erlaubt bis zu vier
Zeilen mit je 60 Zeichen; Leerzeilen zählen nicht. `website` braucht kein
`https://`, `www.muster-it.example` genügt. Passt eine Angabe nicht in
Kopf oder Fuß des Reports, wird sie vor dem Einlösen abgelehnt und in `fields`
genannt. Zur Einlösung das zurückgegebene Objekt `presentation` unverändert übernehmen. Das separate `expires_at` gehört nur
zur Entwurfsantwort.

Vor geschäftlichen personenbezogenen Angaben mit `report_processing_offer` die tatsächlichen Empfängerfakten erfassen. Der Server ordnet passende Angemessenheits-/DPF-/SCC-Wege zu und liefert ausgefüllte Anlagen und vollständige Texte. Die berechtigte Person prüft sie. `report_processing_accept` verlangt ausdrückliche Annahme genau dieser ID/Fassung. Erst den zurückgegebenen Verweis im Entwurf verwenden. Keine Tatsachen erfinden oder Verträge nur zur Freischaltung selbst annehmen. Vertragsangebote laufen nach 30 Minuten ab.

`report_onward_template` bereitet Bedingungen für tatsächliche selbstständige Weiterempfänger vor. Das Ergebnis ist unangenommen und verbraucht nichts. Erst ein tatsächlich geschlossener Vertrag mit Kopie und zutreffenden Unterschriftsbelegen kann das spätere Angebot tragen; das Werkzeug schließt oder unterschreibt keinen Vertrag für andere Parteien.

Für jeden Entwurf und jedes Angebot einen eigenen `request_key` und den unveränderten Body dauerhaft behalten. Annahme und Abruf-Neubindung verwenden die genauen Objekt-IDs, den Digest und das ausdrücklich autorisierte `accept:true`; sie benötigen keinen zusätzlichen Request-Key. Nach unklarem Ergebnis den vollständigen Body wiederholen. Ein geändertes Profil oder erneuertes Angebot ist eine andere Auswahl.

Eine später angenommene aktuelle Grundlage kann mit `report_processing_rebind` weitere Abrufe desselben Originals für denselben tatsächlichen Empfänger und Zweck abdecken. Dateien, Lizenz und Verbrauch ändern sich nicht. Konkret ungedeckte Tatsachen bleiben mit einem genauen Backendcode gehalten; keine pauschale Ländersperre. Die Werkzeuge kaufen weder Abo noch Report.

Für eine vorhandene private Testmail-Anlage im Angebot `facts.private_report` ausdrücklich als `own`, `organization` oder `subprocessor` wählen. Die genauen minimalen technischen Datenkategorien und die Quellenrolle gehören zu einem gesondert angenommenen Zusatz; ein allgemeiner öffentlicher Report-/NonHR-Beleg genügt nicht. Eine private Eigenprobe verlangt den tatsächlichen Verbraucherkäufer, `scope:"report",fields:[],entity_type:"natural_person",private_use:true`. Der Quelldienst verlangt zusätzlich die signierte Käuferzuordnung mit ausdrücklicher Eigenbestätigung. Quellenweisung, Zugriffsländer und Entzüge bleiben auch beim Wechsel der Abrufgrundlage unabhängig maßgeblich. Die Vorbereitung dieses Vertrags erzeugt keinen Scan oder Report.
