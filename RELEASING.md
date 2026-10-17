# Release-Ablauf / Releasing

**English summary.** Releases are packed once, bound by the SHA-256 of the
uncompressed package tar, accepted from a fresh install and then *staged* on
npm. A version becomes public only when a maintainer inspects the staged
tarball and approves it with 2FA. Future CI releases use npm trusted publishing (OIDC) without
long-lived tokens; the trusted publisher may only stage. Owner decisions live
in `release/publication.json`; while any is pending the package stays
`"private": true`, which `npm publish` and `npm stage publish` refuse.

Diese Datei gehört zum Quellrepository und nicht zum npm-Paket.

## 1. Entscheidungen und Kandidat

`release/publication.json` ist die einzige Stelle für Paketname, Version, die
exakte Dateiliste des Pakets und die Entscheidungen zu Lizenz, öffentlicher
Quelle, npm-Inhaber und optionaler MCP-Registry. Solange eine Entscheidung
`pending` ist, bleibt das Paket `private`, die Lizenzangabe `UNLICENSED` und die
Datei `LICENSE` erklärt ausdrücklich, dass keine Rechte erteilt sind.

`npm_owner.account` dokumentiert die Wahl des npm-Namensraums. Der Eintrag
beweist weder Kontobesitz noch Ownerrolle oder 2FA. Diese Voraussetzungen und
die konkrete Uploadfreigabe sind vor jedem erstmaligen Upload gesondert zu
prüfen. Ein lokal gültiger Kandidat ist keine Veröffentlichungserlaubnis.

Nach dokumentierter Entscheidung (mit Fundstelle in `reference`):

```sh
node scripts/release-check.mjs apply --license-file /pfad/zum/gewählten/LICENSE
npm ci --ignore-scripts && npm run check && npm test
npm pack --ignore-scripts --pack-destination /leerer/ordner
node scripts/release-check.mjs candidate --tarball /leerer/ordner/<datei>.tgz
node scripts/acceptance.mjs --tarball /leerer/ordner/<datei>.tgz
node scripts/registry-fixture.mjs --tarball /leerer/ordner/<datei>.tgz
```

`apply` übernimmt die Werte in `package.json`, `package-lock.json` und `LICENSE`
und entfernt `private`. Jede Metadatenänderung ergibt ein neues Tarball mit neuer
Inhaltsbindung (`inventory.tar.sha256`); geprüfte Bytes werden nie umetikettiert.

Werkzeug: Node.js **24.22.0** mit npm **11.19.1**. npm 12 bleibt ein gesondert
geprüfter Kundeninstaller. Die Entwicklungs-Lockdatei bleibt ausschließlich in
der Quelle. Eine veröffentlichte Entwicklungsshrinkwrap kann mit npm 11 zusätzliche
Entwicklungsabhängigkeiten installieren, auch wenn die Dateiinstallation sauber war.
Die lokale Registry-Fixture prüft diesen Installationsweg mit echten npm-Installern
und festen Paketbytes. Sie ersetzt nicht die anschließende Abnahme aus der echten
npm-Registry. Beide Wege müssen Entwicklungsabhängigkeiten beim Kunden ausschließen.

## 2. Erste Version (Paket existiert noch nicht)

npm erlaubt Trusted Publishing erst für ein bestehendes Paket. Die erste
Version legt deshalb ein Maintainer lokal mit interaktiver Sitzung an:

```sh
npm login                                                  # Sitzung, 2FA
npm stage publish ./wolf-agents-mcp-<version>.tgz --access public
npm stage list @wolf-agents/mcp
npm stage download <stage-id>
node scripts/release-check.mjs published --tarball <heruntergeladen>.tgz \
  --integrity <integrity des geprüften Kandidaten> --expect-tar-sha256 <genehmigter Wert>
npm stage approve <stage-id>                               # 2FA
npm logout
```

Beim Anlegen veröffentlicht npm einen Platzhalter `0.0.0-stage`. Diese erste
Version trägt keine Provenance, nur die Registry-Signatur. Danach in den
Paketeinstellungen „Require two-factor authentication and disallow tokens“ setzen.

## 3. Folgeversionen aus GitHub Actions

1. `release/publish.yml.example` als `.github/workflows/publish.yml` übernehmen.
2. Environment `npm-publish` mit dem Owner als Required Reviewer und der
   Deployment-Regel „nur Tags `v*`“ anlegen („Prevent self-review“ bei nur einer
   Person nicht aktivieren).
3. Ruleset für Tags `v*`: Anlegen nur durch Maintainer, kein Ändern oder Löschen.
4. Unmittelbar vor dem ersten Lauf den npm Trusted Publisher anlegen: dieses
   Repository, Workflow-Datei `publish.yml`, Environment `npm-publish`, nur
   `npm stage publish`. Eine ungenutzte neue Bindung verfällt nach zwei Tagen.
5. Tag `v<version>` auf den genehmigten Commit setzen, Workflow auf diesem Tag
   starten und Name, Version, Commit-SHA und Inhaltsbindung eingeben.
6. Gestagtes Tarball wie in Abschnitt 2 herunterladen und mit
   `release-check.mjs published` prüfen, dann `npm stage approve` mit 2FA. Als
   `--integrity` gilt hier der Wert aus der Ausgabe des Prüfjobs
   (`inventory.tgz.integrity`): CI packt selbst, die gzip-Schicht kann vom
   lokalen Kandidaten abweichen; die Inhaltsbindung bleibt gleich.

Der Prüfjob läuft ohne OIDC-Recht und packt und prüft, bevor Abhängigkeitscode
läuft. Der Stage-Job erhält `id-token: write`, führt keinen Repositorycode aus,
prüft selbst die Inhaltsbindung gegen die Eingabe und lädt nur das geprüfte
Artefakt hoch.
Provenance entsteht nur aus einem öffentlichen Repository, dessen Adresse exakt
`repository.url` entspricht.

## 4. Nach der Veröffentlichung

```sh
npm view @wolf-agents/mcp@<version> dist.integrity --json
npm pack @wolf-agents/mcp@<version> --pack-destination /leerer/ordner
node scripts/release-check.mjs published --tarball /leerer/ordner/<datei>.tgz \
  --integrity <dist.integrity> --expect-tar-sha256 <genehmigter Wert>
node scripts/acceptance.mjs --tarball /leerer/ordner/<datei>.tgz --install-spec @wolf-agents/mcp@<version>
npm install --prefix /leerer/kundenordner --save-exact --ignore-scripts @wolf-agents/mcp@<version>
npm ls --all --json --prefix /leerer/kundenordner
npm audit signatures --prefix /leerer/kundenordner
```

`npm ls` darf nur das Paket, `@modelcontextprotocol/server`,
`@modelcontextprotocol/core` und `zod` in den Fassungen der Shrinkwrap zeigen,
keine Entwicklungsabhängigkeiten.

## 5. Rückweg

Veröffentlichte Versionen bleiben unveränderlich. Ein fehlerhaftes Release
wird mit `npm deprecate @wolf-agents/mcp@<version> "<Grund>"` markiert und durch
eine neue Version ersetzt; `latest` kann mit `npm dist-tag` auf eine geprüfte
Version zurückgesetzt werden. Kundinnen und Kunden installieren exakte
Versionen und wechseln bewusst. Bereits angenommene Plattformaufträge bleiben
über dieselben Request-Keys fortsetzbar.
