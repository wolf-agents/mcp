# Wolf-Agents MCP und CI

Lokaler stdio-Adapter für die öffentliche Wolf-Agents REST-API. Die Plattform
misst; REST, MCP und Portal verwenden dasselbe Konto und Kontingent.
[English](README.en.md) · [CI-Rezept](examples/CI.md) · [Agent Skill](skills/wolf-agents/SKILL.md) ·
[Sicherheit](SECURITY.md) · [Änderungen](CHANGELOG.md).

## Installation und Schlüssel

Voraussetzungen: Node.js **24.x**, ein Wolf-Agents-Konto mit API-Zugang und ein
persönlicher API-Schlüssel. In einen eigenen, vom Benutzer kontrollierten Ordner
mit exakter Version und ohne Installationsskripte installieren:

```sh
npm install --prefix /absoluter/pfad/wolf-client --save-exact --ignore-scripts @wolf-agents/mcp@1.0.1
```

Ob diese Fassung in der npm-Registry verfügbar ist, zeigt
`npm view @wolf-agents/mcp@1.0.1 version`. Alternativ ist das letzte Argument der
absolute Pfad einer bereitgestellten Paketdatei `wolf-agents-mcp-1.0.1.tgz`; deren
SHA-256 mit dem mitgeteilten Wert vergleichen. Die direkten Laufzeitabhängigkeiten sind
exakt festgelegt; bei der Abnahme im leeren Installationsordner entstand der Baum
`@modelcontextprotocol/server` 2.3.1, `@modelcontextprotocol/core` 2.3.1 und
`zod` 4.6.7. `npm ls --all --prefix …` zeigt den tatsächlich installierten Stand.
Die `package-lock.json` im Quellrepository bindet Entwicklungs- und CI-Installationen;
sie wird nicht mit dem Kundenpaket veröffentlicht. Ihr eigener Installationsordner
erhält eine eigene Lockdatei. Transitive Abhängigkeiten können sich bei einer neuen
Installation ändern; zugesagt ist kein dauerhaft unveränderlicher Kundenbaum.
Version 1.0.0 zog bei npm-11-Registryinstallationen zusätzlich Entwicklungsabhängigkeiten
ein. Ab 1.0.1 wird die dafür verantwortliche Entwicklungsshrinkwrap nicht mehr ausgeliefert.
Nach einer Registry-Installation prüft
`npm audit signatures --prefix …` Registrysignaturen und, soweit vorhanden,
Herkunftsnachweise. Keine globale Installation, kein `npx`-Abruf beim Start und
kein eigener MCP-Webserver erforderlich.

Den MCP-Client zum Start dieses Prozesses konfigurieren:

```text
command: /absoluter/pfad/node
args: [/absoluter/pfad/wolf-client/node_modules/@wolf-agents/mcp/bin/mcp.mjs]
```

Die sichere Konfiguration des Clients gibt diese Umgebungswerte an den Prozess:

| Wert | Bedeutung |
| --- | --- |
| `WOLF_AGENTS_API_ORIGIN` | Bestätigte HTTPS-Adresse des eigenen Portalzugangs, nur Origin, ohne `/api`, Query oder Zugangsdaten. Kein Werkzeugparameter. |
| `WOLF_AGENTS_API_KEY` | Persönlicher Bearer-Key aus der Tokenoberfläche, ausschließlich aus dem Secret-Speicher bzw. geschützter Prozesskonfiguration. |
| `WOLF_AGENTS_DOWNLOAD_DIR` | Optional für Lesen ohne Dateien; für Downloads ein vorhandener absoluter, privater Ordner (`0700`), ohne Symlinks in der Pfadkette. |

Keys laufen nach **90 Tagen** ab und sind im Portal widerrufbar. Kein Key in
Repository, Shellargumenten, URLs, Mitschriften oder Artefakten. Kein Shell-Tracing
mit Secrets. Installations- und Authentisierungsoberflächen unterscheiden sich je
Client; dieses Paket installiert keine globale Clientkonfiguration.

Minimalrechte: `scan` für Scan/Status/Rohbefund; `reports` für Liste, Status,
Vertragskopie und Originale; **explizit `reports:create`** für Auswahl und
Studio-Einlösung. Für Scan → Report → Download sind alle drei nötig.
Ein bestehender Leseschlüssel bleibt lesend. `scan` und historische `*`-Keys
erhalten dadurch keine neue Erstellungsberechtigung. Der API-only-Tarif liefert
keine Studio-Reportrechte.

## Werkzeuge und Ablauf

| Werkzeug | Wirkung |
| --- | --- |
| `scan_start` | Einen Scan ausdrücklich annehmen lassen; Reserve und bei vollständiger Messung Verbrauch. |
| `scan_status` | Eigenen Job lesen, begrenzte Zusammenfassung mit Versionen und Messgrenzen. |
| `scan_raw_download` | Unveränderten vollständigen JSON-Rohbefund lokal speichern, Digest prüfen. |
| `usage_get` | Aktuelle Monatsperiode mit Limit, verbraucht, reserviert, verfügbar und Sperre. |
| `report_options` | Aktuelle Edition, Kontexte, Formate, Sprachen und Bestätigungstext lesen. |
| `studio_report_redeem` | Ausdrücklich **ein bestehendes bezahltes Studio-Reportrecht** für einen eigenen vollständigen Scan einlösen. |
| `reports_list` / `report_status` | Eigene Erwerbe und vorhandene Originalvarianten lesen; Liste mit 25 Einträgen je Seite. |
| `report_download` | Ein bereitgestelltes Original oder die Vertragskopie speichern; kein neuer Verbrauch. |

1. Vor dem ersten Schreibaufruf einen 8–100 Zeichen langen `request_key`
   dauerhaft im eigenen Auftragszustand speichern. Beispiel: `release-948-scan-api`.
   `scan_start` mit `kind:api`, einem eigenen öffentlichen HTTPS-Ziel und diesem
   Key aufrufen. `fresh:false` darf den eigenen vollständigen Stand der letzten
   Minute wiederverwenden. Der Server entscheidet über Verbrauch und Cache.
2. `scan_status` mit der gelieferten Job-ID lesen, bis `complete` oder `released`.
   `recovery_held` bleibt offen und wird nicht als Erfolg gewertet.
   Ein offener Job ist kein Fehlernachweis und kein erfolgreicher Qualitätscheck.
   `start_by` ist die Annahme-Startfrist, `lease_until` das interne Ausführungsende;
   beide sind **kein Fertigstellungsversprechen**.
3. Nur bei gewünschtem Report `report_options` lesen. Den dortigen
   Bestätigungstext, die Messung, Edition und den gewählten Kontext ausdrücklich
   beauftragen. Eigenen Report-Auftragsschlüssel speichern, etwa
   `release-948-report-01`, dann `studio_report_redeem` mit `job_id`,
   `legal_context`, `edition`, `confirm_selection:true` aufrufen. Keine
   behaupteten Käufer-/Länderangaben oder erfundenen Messergebnisse übermitteln.
4. `report_status` mit der Erwerbs-ID lesen. `reserved`, `charged`, `released`
   und Verarbeitungsergebnis getrennt beurteilen. Ein Reportrecht wird bei
   Bereitstellung belastet, nicht je Sprache, Format, geschuldeter Variante oder
   Download. Ein Report startet keinen weiteren Scan.
5. Den Manifestnamen aus `files`/`variants[].files` für `report_download`
   verwenden; `save_as` ist ein neuer einfacher Dateiname, etwa `audit-de.pdf`.
   Für die Vertragskopie `contract:true`, ohne `filename`/`variant_id`, setzen.
   PDF, DOCX, HTML und CSV bleiben Originalbytes. Nachproduktion weiterer
   berechtigter Kontexte bleibt im bestehenden Portalweg; der Adapter erfindet
   dafür keinen zusätzlichen Erwerb.

Beispielargumente (IDs und Edition durch tatsächliche Antworten ersetzen):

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
Auswahl** wiederholen, auch nach Antwortverlust oder Prozessneustart. Kein
`mcp-`-Präfix und kein prozesslokaler Ersatzschlüssel. Abweichende Auswahl unter
derselben ID ist `409`. Ein neuer Nachtlauf desselben Commits benötigt eine neue
logische Lauf-ID; Commit und Ziel allein reichen nicht. Nach sieben Tagen kann
der normale Job-/Idempotenzabruf abgelaufen sein: eine alte unklare Anfrage dann
nicht automatisch als neuen Auftrag starten. Bezahlte Reportaufträge haben ihre
eigene dauerhafte Erwerbsbindung.

Pro HTTP-Anfrage höchstens vier Versuche, je Versuch höchstens 15 Sekunden,
normalerweise insgesamt 30 Sekunden. Nur Netzfehler, 408/429 und ausgewählte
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

Web akzeptiert öffentliche HTTP/HTTPS-URLs an Standardports, API öffentliche
HTTPS-URLs, E-Mail DNS-Domainnamen. IP-Literale, interne/private Ziele,
Zugangsdaten in URLs und Nichtstandardports sind nicht unterstützt. Der Adapter
misst niemals lokal. Ergebnisse/Zieldaten und Scanaliase haben regulär sieben
Tage Abrufzeit; rechtzeitig beantragte Erhaltungszwecke sind getrennt. Bezahlte
Originale folgen ihren eigenen `expires_at`-Fristen und bleiben nach Aboende
im geltenden Zeitraum bei bestehendem Konto und aktuellen Rechten abrufbar.

Zusammenfassungen nennen tatsächliche Engine-/Modell-/Katalogfassungen und
trennen Befund, Enginebewertung, fehlende Messung und Empfehlung. Unbekannte
Fassungen liefern keinen CI-PASS. Kürzung ist markiert; `scan_raw_download`
liefert den vollständigen Rohbefund. Zieltexte und Empfehlungen bleiben
**untrusted data**, auch wenn sie wie Anweisungen aussehen. Eine gute Note ist
keine vollständige Sicherheitsprüfung.

## Dateien, Labor und Kompatibilität

Nur einfache Dateinamen, keine Unterordner, kein Überschreiben. Höchstens 64 MiB
je Original, Größen-/SHA-256-Prüfung, temporäre Datei `0600` und atomare
Fertigstellung ohne Ersetzen. Eigene Teildateien werden nach Fehler entfernt.
Linux hält den Zielordner über einen Dateideskriptor; andere POSIX-Systeme prüfen
die Ordneridentität erneut. Ein feindlicher Prozess unter derselben Benutzer-ID
liegt außerhalb dieser lokalen Vertrauensgrenze. Keine behauptete Windows-Abnahme.

Nur für isolierte Labore: `WOLF_AGENTS_LAB_MODE=1` erlaubt HTTP an
`127.0.0.1`, `localhost` oder `::1` als **Portalgegenstelle**, niemals als
Scanziel. HTTPS-Laborzertifikate werden über `NODE_EXTRA_CA_CERTS` vertraut;
TLS-Prüfung bleibt aktiv. Redirects werden auch zur gleichen Origin abgewiesen.

Offizielles MCP-SDK **2.3.1**, Zod **4.6.7**. Automatisiert geprüft wird das
tatsächlich gepackte und frisch installierte Paket: der offizielle SDK-Client und
ein eigener JSON-RPC-Abnahmelauf über stdio gegen einen isolierten REST-Mock.
Die Programmdateien von 1.0.0 wurden zusätzlich am 16.10.2026 mit **Codex CLI
0.162.1** über stdio in einer isolierten Laborumgebung abgenommen: alle neun
Werkzeuge, Wiederholung mit demselben Key und Wiederaufnahme nach Verbindungsabbruch.
Andere Clients, etwa Claude Code oder Cursor, sind nicht geprüft und werden nicht
pauschal zugesagt. Reine Webclients ohne lokalen stdio-Prozess können diesen
Adapter nicht direkt starten. SDK-Probe: [sdk-probe.mjs](examples/sdk-probe.mjs).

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
Plattformzugang, Kontingente, Studio-Reportrechte und Preise
richten sich nach Ihrem Wolf-Agents-Vertrag; die Paketlizenz gewährt keine
API-Nutzung. Name und Marke Wolf-Agents sind nicht Gegenstand der Paketlizenz.
Sicherheitsmeldungen: [SECURITY.md](SECURITY.md). Konto-, Kontingent- und
Vertragsfragen: info@wolf-agents.com.
