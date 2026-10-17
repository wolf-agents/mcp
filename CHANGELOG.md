# Änderungen / Changelog

## 1.0.1

- Entwicklungs-Lockdatei nur noch als `package-lock.json` in der Quelle;
  das Kundenpaket enthält keine Entwicklungsshrinkwrap mehr. Dadurch installiert
  npm 11 aus der Registry keine zusätzlichen Entwicklungsabhängigkeiten. /
  Keep the development lockfile in source only, preventing npm 11 registry
  installations from pulling in development-only packages.
- Registry-Installationsregression mit dem echten npm-Installer und einer lokalen
  Fixture vor Veröffentlichung; unveränderte REST-/Toolrechte und direkte
  Laufzeitabhängigkeiten. / Add a pre-publication registry-install regression;
  REST/tool permissions and direct runtime dependencies are unchanged.

## 1.0.0

Erste Fassung / first version.

- Lokaler stdio-MCP-Server `wolf-agents-mcp` mit neun Werkzeugen für Scan,
  Status, Rohbefund, Kontingent, Reportoptionen, ausdrückliche Studio-Einlösung,
  Erwerbe und sichere Originaldownloads. / Local stdio MCP server with nine
  tools for scans, status, raw results, quota, report options, explicit Studio
  redemption, acquisitions and safe original downloads.
- CI-Client `wolf-agents-ci` mit vorab ausgegebener stabiler Auftragsidentität
  und Exitcodes 0/1/2. / CI client with a stable request identity emitted before
  the first mutation and exit codes 0/1/2.
- Exakte Direktabhängigkeiten; `npm-shrinkwrap.json` beschreibt den geprüften
  Laufzeitbaum. / Exact direct dependencies; `npm-shrinkwrap.json` records the
  verified runtime tree.
