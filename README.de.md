# Wolf-Agents MCP und CI

Lokaler stdio-Adapter und begrenzter CI-Client für die authentisierte
Wolf-Agents REST-API. Die Plattform misst; REST, MCP und Portal verwenden
dasselbe Konto, dieselben Rechte und dasselbe Kontingent.

[English](README.md) · **Deutsch** · [CI-Rezept](examples/CI.md) ·
[Agent Skill](skills/wolf-agents/SKILL.de.md) · [Sicherheit](SECURITY.md) ·
[Änderungen](CHANGELOG.md)

Version 1.1.0 liest Web-Katalog 1.15, E-Mail-Katalog 1.12 und
API-Katalog 1.7 sowie die unter `supportedVersions` genannten älteren
Fassungen. Version 1.0.4 liest bis Web 1.11, E-Mail 1.10 und API 1.5.
Prüfen Sie vor der Umstellung, ob der installierte Client den neuen Katalog
als `supported` erkennt. Mit einer unbekannten Fassung kann die CI-Prüfung
nicht bestehen. Die Werkzeuge für die eigene Reportidentität setzen 1.0.3
oder neuer voraus. Maßgeblich ist die englische [README.md](README.md).

## Erste Schritte

1. Unter `https://app.wolf-agents.com` ein Konto anlegen und die E-Mail-Adresse
   bestätigen. Die API bedient nur aktive Konten mit bestätigter Adresse.
2. Öffnen Sie [MCP im Portal](https://app.wolf-agents.com/portal/mcp) und wählen
   Sie Ihr Programm. Folgen Sie der [schnellen Einrichtung](#schnelle-einrichtung)
   oder [installieren Sie von Hand](#installation-von-hand). Lassen Sie das Portal offen.
3. Warten Sie, bis die Einrichtung den API-Key anfordert. Erstellen Sie ihn im
   Portal mit dem vorausgewählten Recht und klicken Sie auf **Kopieren**.
   Sie sehen ihn nur einmal. Fügen Sie ihn nie in den Chat ein.
   Weitere Rechte finden Sie unter [Schlüssel](#lokale-stdio-konfiguration-und-schlüssel).
4. Sobald die Einrichtung den Eintrag bestätigt, beenden Sie Ihr Programm ganz
   und öffnen es neu. Bitten Sie Ihren Assistenten, mit `usage_get` bei
   `wolf-agents` nachzusehen, wie viele Checks noch frei sind.
   Das zählt nicht als Check.

Bei Freischaltung gibt es für Konten ohne Plan kostenlose Scans ohne Report. REST, MCP und
CI teilen sich die Tagesmenge. **Nur Checks** enthält eine monatliche Menge an Scans.

**Business 10**, **Business 25** und **Business 50** enthalten zusätzlich
10, 25 oder 50 Reportrechte je Monat für eigene vollständige Scans.
Nur für geschäftliche Nutzung. Gültige EU-Umsatzsteuer-ID erforderlich.
Bei jeder neuen Bestellung und jedem Wechsel zu Business bestätigen Sie
im Portal, dass Sie geschäftlich kaufen. Ohne ID stehen Ihnen Einzelreport
und „Nur Checks“ zur Wahl. Bestehende Reportrechte bleiben gültig.
Pläne werden ausschließlich im Portal gekauft. Dieser Client kann weder
kaufen noch den Plan wechseln oder einen Bezahlvorgang starten.

Die API-Anleitung des Portals steht unter `https://app.wolf-agents.com/api-guide`.
Preise und aktuelle Planmengen zeigt das Portal, nicht dieses Paket; `usage_get`
liest die eigenen aktuellen Grenzen.

API-Felder, Werkzeugnamen und Fehlercodes sagen für Reportrechte „Studio“, etwa
`studio_report_redeem` und `studio_period_required`. Gemeint sind die
Reportrechte aus Business 10, Business 25 und Business 50.

## Schnelle Einrichtung

Ein Befehl verbindet ein Programm auf Ihrem Computer mit Ihrem Konto. Geben Sie
zuerst im Terminal `node --version` ein. Sie brauchen eine stabile Version von
**Node.js 24 (ab 24.24.0)** oder **26 (ab 26.15.1)**. Fehlt der Befehl,
installieren Sie [Node.js](https://nodejs.org/en/download), öffnen Sie ein neues
Terminal und prüfen Sie erneut. Aktualisieren Sie eine unsichere Version,
**bevor** Sie `npx` oder `npm` starten. Braucht ein anderes Projekt Ihre Version, lesen Sie
[Node.js neben einer älteren Version](#nodejs-neben-einer-älteren-version).

Schließen Sie das Programm, das Sie verbinden möchten. Führen Sie **eine**
der folgenden Zeilen im eigenen Terminal aus. Der Befehl fragt nach Ihrem
Programm. Für [Claude Desktop unter Windows](#claude-desktop) gilt die
Anleitung im Portal. Ist Ihr Programm nicht dabei, folgen Sie dem Abschnitt
[Andere Programme](#andere-programme).

| System | Befehl |
| --- | --- |
| macOS, Linux | `cd ~ && npx -y @wolf-agents/mcp@latest setup --key-from-clipboard` |
| Windows (PowerShell) | `cd ~; npx.cmd -y @wolf-agents/mcp@latest setup --key-from-clipboard` |

| Teil | Was er tut |
| --- | --- |
| `npx … @latest` | Lädt MCP von Wolf-Agents in der neuesten Fassung. |
| Optional `--program claude-code` | Trägt es in Claude Code ein. Die anderen Namen sind `claude-desktop`, `codex`, `antigravity`, `vscode`, `cursor` und für [jedes andere Programm](#andere-programme) `other`. Ohne diese Angabe lässt der Befehl Sie wählen. |
| `--key-from-clipboard` | Übernimmt Ihren kopierten API-Key. So kann ein Assistent den Befehl für Sie starten, und der Key steht nie im Chat. Ohne diese Angabe fragt der Befehl den Key verdeckt ab. |

1. Fügen Sie den Befehl in Ihr Terminal ein und drücken Sie Enter. Geben Sie
   die Nummer Ihres Programms ein, drücken Sie Enter und warten Sie auf die
   Aufforderung zum Kopieren.
2. Erstellen Sie im Portal auf der Seite
   [MCP](https://app.wolf-agents.com/portal/mcp#api-key) Ihren API-Key und
   kopieren Sie ihn. Der Befehl holt ihn sich selbst und sagt Ihnen das.
3. Beenden Sie das Programm ganz und öffnen Sie es neu. Fragen Sie Ihren
   Assistenten, wie viele Wolf-Agents-Checks Sie heute noch haben. Das verbraucht
   keinen Check.

Zeigt `npm` beim Laden `ENOTFOUND` oder `ETIMEDOUT`, prüfen Sie Ihre
Internetverbindung. Im Firmennetz fragen Sie Ihre IT, ob npm erlaubt ist.
Starten Sie denselben Befehl noch einmal, sobald Sie Zugang haben. Warten
Sie mit dem Kopieren des Keys auf die Aufforderung.

In Ihrem eigenen Terminal wartet der Befehl bis zu 10 Minuten auf den Key, mit
Strg+C brechen Sie ab. Startet ihn ein Assistent oder ist seine Eingabe oder
Ausgabe kein Terminal, wartet er bis zu 100 Sekunden, denn Assistenten beenden
Befehle oft nach zwei Minuten.

Liegt schon vor dem Start ein Key in der Zwischenablage, nimmt der Befehl ihn,
außer Ihr Programm hat schon einen anderen. Den ersetzt er nie von selbst: In
Ihrem eigenen Terminal fragt er Sie vorher. Startet ihn ein Assistent, ändert er
nichts und sagt, wie es weitergeht. Kopieren Sie den Key deshalb erst, wenn der
Befehl danach fragt.

Lassen Sie den Wechsel in Ihren Benutzerordner stehen. Im Ordner eines Projekts
würde `npx` ein Paket starten, das dort liegt, oder die Registry fragen, die das
Projekt nennt.

Lesen Sie den Befehl, bevor Sie ihn starten, wie jeden Befehl von einer Website.
macOS kann das Einfügen in Terminal anhalten, weil der Text aus dem Browser
kommt. Das heißt nicht, dass damit etwas nicht stimmt: Vergleichen Sie ihn mit
der Zeile oben und fügen Sie ihn nur ein, wenn beide gleich sind.

Ältere Keys ohne `wolfagents_` funktionieren in einer bestehenden Verbindung
weiter. Behalten Sie den Eintrag und aktualisieren Sie das Paket
[von Hand](#installation-von-hand) oder erstellen Sie für die schnelle
Einrichtung einen neuen Key. Ändern Sie den Key selbst nie.

Ein neuer API-Key enthält `wolfagents_` hinter der Zahl am Anfang, zum Beispiel
`123|wolfagents_…`. Daran und an der Prüfsumme erkennt der Befehl einen
vollständigen Key und prüft ihn mit kostenlosen Anfragen an
`app.wolf-agents.com`. Er zeigt den Key nicht, sondern nennt nur das Programm und
die Datei, in die der Key kommt. Anderer Inhalt der Zwischenablage wird nie
angezeigt, gespeichert oder verschickt.

Ist der Key eingetragen, sieht der Befehl nach, ob er noch in der Zwischenablage
liegt, leert sie und sieht noch einmal nach. Liegt der Key dann noch dort oder
lässt es sich nicht feststellen, sagt er das. Kopieren Sie in diesem Augenblick
nichts anderes, denn es könnte verloren gehen.

Für Checks braucht der API-Key das Recht „Checks starten und Ergebnisse lesen“.
Ein neuer Key von der Seite „MCP“ hat es. Der Befehl trägt einen Key erst ein,
wenn die Plattform das bestätigt hat. Fehlt Ihrem das Recht, wartet er auf einen
anderen. Möchten Sie ihn trotzdem eintragen, zum Beispiel nur für Reports, starten
Sie den Befehl in Ihrem eigenen Terminal und beantworten Sie seine Frage.

| Rückgabewert | Bedeutung |
| --- | --- |
| 0 | Fertig. Der Text sagt, was geschehen ist. |
| 1 | Sie müssen zuerst etwas tun. Der Text sagt, was. Ist der Key schon eingetragen und danach etwas gescheitert, nennt er die Datei. |
| 2 | Keine Einstellung wurde geändert. Starten Sie denselben Befehl noch einmal, zum Beispiel weil rechtzeitig kein Key kopiert wurde oder die Plattform nicht geantwortet hat. |

Startet ein anderes Programm den Befehl unter Windows über `powershell -Command`,
macht PowerShell aus der 2 eine 1. Richten Sie sich dann nach dem Text.

`setup --help` zeigt das alles in Kürze.

### Andere Programme

| System | Befehl |
| --- | --- |
| macOS, Linux | `cd ~ && npx -y @wolf-agents/mcp@latest setup --program other` |
| Windows (PowerShell) | `cd ~; npx.cmd -y @wolf-agents/mcp@latest setup --program other` |

Mit `--program other` legt der Befehl dieses Paket auf Ihren Computer und zeigt
Ihnen den fertigen Eintrag: den vollständigen Pfad zu Node.js, die Datei, die
Adresse und einen Platzhalter für den API-Key. Er ändert keine Einstellungen,
liest die Zwischenablage nicht und fragt nicht nach dem Key. Sie ergänzen den
Eintrag in den Einstellungen Ihres Programms und setzen den Key selbst ein. Das
geht mit jedem Programm, das MCP-Server auf dem Computer starten kann. Fragt Ihres
die Werte einzeln ab, nehmen Sie die Liste unter dem Eintrag.

Mistral Vibe zum Beispiel führt seine Server in `~/.vibe/config.toml`. Ergänzen
Sie am Ende diese Tabelle mit den beiden Pfaden aus dem Befehl und behalten Sie
vorhandene Einträge bei. Steht in der Datei die Zeile `mcp_servers = []`,
entfernen Sie diese Zeile.

```toml
[[mcp_servers]]
name = "wolf-agents"
transport = "stdio"
command = '/voller/Pfad/zu/node'
args = ['/voller/Pfad/zu/mcp.mjs']
env = { WOLF_AGENTS_API_ORIGIN = "https://app.wolf-agents.com", WOLF_AGENTS_API_KEY = "IHR-KEY" }
```

Danach zeigt `/mcp status` in Vibe den Eintrag `wolf-agents`. Tragen Sie den Key
nicht mit `vibe mcp add … --env` ein: Er bliebe im Verlauf Ihrer Shell stehen.
Das folgt der [Anleitung von Mistral](https://docs.mistral.ai/vibe/code/cli/mcp-servers).
Mit Vibe selbst haben wir es nicht getestet.

### Mehrere Konten

Nutzen Sie Claude Code mit mehreren Konten, hat jedes einen eigenen Ordner in
`CLAUDE_CONFIG_DIR`. Ein Alias in Ihrer Shell setzt ihn für Claude Code, aber
nicht für diesen Befehl. Setzen Sie ihn deshalb auch hier:

```sh
cd ~ && CLAUDE_CONFIG_DIR="$HOME/.claude-b" npx -y @wolf-agents/mcp@latest setup --program claude-code --key-from-clipboard
```

In Windows PowerShell:

```powershell
$env:CLAUDE_CONFIG_DIR="$HOME\.claude-b"; cd ~; npx.cmd -y @wolf-agents/mcp@latest setup --program claude-code --key-from-clipboard
```

Die Variable bleibt danach in diesem Fenster gesetzt.
`Remove-Item Env:CLAUDE_CONFIG_DIR` entfernt sie.

Mit `CODEX_HOME` und `COPILOT_HOME` geht es genauso. Geben Sie den vollständigen
Pfad an: Einen relativen lehnt der Befehl ab, denn welcher Ordner damit gemeint
ist, hängt davon ab, wo Ihr Programm startet. Der Befehl nennt die Datei, bevor er
einen Key übernimmt.

### Node.js neben einer älteren Version

Braucht ein anderes Projekt ein älteres Node.js, ersetzen Sie es nicht. Mit einer
Versionsverwaltung installieren Sie Node.js 24 daneben und nehmen es nur für
diesen Befehl:

| Versionsverwaltung | Befehle |
| --- | --- |
| nvm | `nvm install 24`, dann `cd ~ && nvm exec 24 npx -y @wolf-agents/mcp@latest setup …` |
| fnm | `fnm install 24`, dann `cd ~ && fnm exec --using=24 npx -y @wolf-agents/mcp@latest setup …` |

Der Eintrag nennt den genauen Pfad dieses Node.js. Ihr Programm startet es von
dort, egal welche Version Ihre Projekte benutzen. Entfernen Sie diese Version
später, starten Sie den Befehl noch einmal.

### Was der Befehl ändert

- Er kopiert dieses Paket nach `~/.wolf-agents/mcp/<Version>`, denn der
  Zwischenspeicher von `npx` kann jederzeit geleert werden. Ihr Programm startet
  diese Kopie und lädt nichts herunter.
- Er ergänzt oder erneuert den Eintrag `wolf-agents` in den persönlichen
  Einstellungen des Programms und nennt die Datei, bevor er den Key übernimmt. In
  der Datei von Codex bleibt alles andere, wie es ist. Eine JSON-Datei schreibt er
  neu: Alle anderen Werte bleiben, Leerzeichen und Zeilenenden werden einheitlich.
  Haben Sie den Eintrag abgeschaltet oder seine Werkzeuge eingeschränkt, bleibt das
  so, und der Befehl sagt es Ihnen. Steht in einem älteren Eintrag etwas, womit
  Wolf-Agents nicht startet, etwa eine abgeschaltete Prüfung der Zertifikate, hält
  er an und nennt es.
- Startet der Eintrag `wolf-agents` etwas anderes als dieses Paket, ändert der
  Befehl ihn nicht. Klären Sie zuerst, wozu er gehört. Sie können Wolf-Agents auch
  [von Hand](https://app.wolf-agents.com/portal/mcp#by-hand) unter einem anderen
  Namen eintragen.
- Bei Claude Code kann ein Projekt einen eigenen Eintrag `wolf-agents` haben,
  vielleicht für ein anderes Konto. Er wird nicht geändert und gilt dort weiter.
  Der Befehl sagt, wie viele Projekte einen haben. Soll dort auch der neue gelten,
  führen Sie im Ordner des Projekts `claude mcp remove wolf-agents --scope local`
  aus.
- Beenden Sie Ihr Programm ganz, bevor Sie den Befehl starten, außer Ihr Assistent
  führt ihn in diesem Programm aus. Speichert das Programm seine Einstellungen,
  während der Befehl sie ändert, beginnt er mit dem gespeicherten Stand von vorn.
  Tauscht ein Programm genau im selben Augenblick die ganze Datei aus, kann dessen
  letzte Änderung trotzdem verloren gehen.
- Während der Befehl die Einstellungen ändert, liegt daneben eine Kopie mit Ihrem
  Key. Am Ende löscht er sie. Gelingt das nicht, nennt er die Datei. Löschen Sie
  sie dann selbst.
- Starten Sie ihn noch einmal, um den Key zu erneuern oder auf eine neue Version
  zu wechseln. Ordner älterer Versionen bleiben, weil ein anderes Programm sie
  noch verwenden kann. Sie können einen löschen, wenn ihn kein Programm mehr in
  seinen Einstellungen nennt.

Zum Trennen entfernen Sie den Eintrag `wolf-agents` aus den
Einstellungen des Programms. Prüfen Sie vor dem Aufräumen, ob andere Programme
den Key oder die Installation verwenden. Einen nicht mehr benötigten Key
sperren Sie im Portal unter **API-Keys**. Löschen Sie den Ordner
`~/.wolf-agents/mcp` erst, wenn kein Programm mehr darauf zugreift.

### Claude Desktop

- **Windows:** Der Befehl trägt nichts ein. Je nach Installation liest Claude
  Desktop eine andere Datei. Sie können Claude Code verbinden. Der Eintrag
  gilt auch in Claude Desktop unter „Code“. Für den Chat tragen Sie Wolf-Agents
  [von Hand](https://app.wolf-agents.com/portal/mcp?client=claude-desktop&os=windows#by-hand)
  ein. Die Suchzeile im Portal öffnet die zuletzt geänderte Datei. Gerade bei
  der Store-App kann das die falsche sein. Prüfen Sie Pfad und Profil.
  Tragen Sie im Zweifel keinen Key ein. Prüfen Sie nach dem Neustart, ob
  „wolf-agents“ unter Einstellungen → Entwickler steht.
- **macOS und Linux:** Claude Desktop schreibt seine Einstellungen zurück,
  solange es läuft, und würde den neuen Eintrag entfernen. Der Befehl wartet, bis
  Sie es beendet haben. Startet Claude Desktop selbst den Befehl für Sie, führen
  Sie ihn stattdessen in Ihrem eigenen Terminal aus.

### Firmennetze

`npm` benutzt den Proxy aus `HTTPS_PROXY` von selbst, Node.js nicht. Der Befehl
sagt Ihnen, wenn es daran liegt, und zeigt die Zeile, die hilft. Diese
Einstellungen gibt es:

| Einstellung | Wirkung |
| --- | --- |
| `NODE_USE_ENV_PROXY=1` | Node.js benutzt `HTTPS_PROXY` und `NO_PROXY`. |
| `NODE_USE_SYSTEM_CA=1` | Node.js vertraut den Zertifikaten, denen Ihr Computer vertraut. |
| `NODE_EXTRA_CA_CERTS=/pfad/zu/firma.pem` | Node.js vertraut zusätzlich den Zertifikaten in dieser Datei. |

Was Sie für den Befehl setzen, steht danach auch im Eintrag `wolf-agents`, weil Ihr
Programm die Einstellungen Ihres Terminals nicht weitergibt. Enthält die Adresse
Ihres Proxys ein Passwort, steht es dann ebenfalls in dieser Datei. Ältere
Einstellungen dieser Art, die Ihr Terminal nicht mehr benutzt, bleiben im Eintrag.
Der Befehl nennt sie, damit Sie sie löschen können, falls Ihr Programm Wolf-Agents
nicht erreicht.

### Wo Ihr API-Key liegt

- Der Key steht **im Klartext** in der Einstellungsdatei des Programms, weil das
  Programm ihn lesen muss. Unter macOS und Linux kann nur Ihr eigenes
  Benutzerkonto diese Datei lesen. Unter Windows gelten die Rechte Ihres
  Benutzerordners. Der Befehl schreibt den Key nur, wenn Windows bestätigt, dass
  außer Ihnen, dem System und Administratoren niemand die Datei lesen kann. Sonst
  lehnt er ab, auch wenn ein weiteres Programm oder Konto Zugriff bekommen hat.
  Das Portal zeigt Ihnen dann dieselben Einstellungen zum
  [Eintragen von Hand](https://app.wolf-agents.com/portal/mcp#by-hand).
- Jedes Programm, das unter Ihrem Benutzerkonto läuft, kann diese Datei öffnen,
  auch Ihr Assistent. Halten Sie sie aus Repositories und geteilten Sicherungen
  heraus.
- Ist die Einstellungsdatei oder ein Ordner auf dem Weg dorthin eine
  Verknüpfung, lehnt der Befehl ab. Solche Verknüpfungen führen oft in einen
  geteilten oder veröffentlichten Ordner. Ersetzen Sie die Verknüpfung oder
  tragen Sie Wolf-Agents wie unten beschrieben von Hand ein. Ein Ordner, den Sie
  mit `CODEX_HOME`, `CLAUDE_CONFIG_DIR` oder `COPILOT_HOME` gewählt haben, darf
  eine Verknüpfung sein. Auch eine schreibgeschützte Datei ersetzt er nicht, und
  keine auf einem Laufwerk ohne harte Links, zum Beispiel mit FAT oder exFAT.
- Starten Sie den Befehl mit Ihrem eigenen Benutzerkonto, ohne `sudo`. Damit
  lehnt er ab, denn Ihr Programm könnte sonst seine eigenen Einstellungen nicht
  mehr ändern.
- Ein Verlauf der Zwischenablage behält, was Sie kopiert haben, auch nach dem
  Leeren: der von Windows (Windows-Taste + V), der in Spotlight am Mac, der eines
  Zusatzprogramms oder eine Zwischenablage, die sich Ihre Geräte teilen. Löschen
  Sie den Key dort.
- Nimmt der Befehl einen Key, der schon vorher in der Zwischenablage lag, sagt er
  das und nennt den Plan oder die kostenlosen Checks des Kontos, damit Sie ein
  falsches bemerken.

### Wenn der Befehl Ihre Zwischenablage nicht sieht

Unter Linux braucht das Lesen der Zwischenablage `wl-clipboard`, `xclip` oder
`xsel`. Gibt es keine Zwischenablage, die der Befehl lesen kann, sagt er das und
fragt den Key stattdessen verdeckt ab. Startet Ihr Assistent den Befehl, bekommt
er die Zeile, die Sie in Ihrem eigenen Terminal ausführen können.

Über SSH, in einem Container und in WSL gibt es manchmal eine Zwischenablage, die
nicht die ist, in die Sie kopieren. Lassen Sie dann `--key-from-clipboard` weg
und fügen Sie den Key ein. Ein Programm unter Windows braucht den Befehl für
Windows, nicht den in WSL. Arbeitet Ihr Assistent in einer geschützten Umgebung,
erlauben Sie dem Befehl den Zugriff auf das Netz und das Schreiben in Ihren
Benutzerordner, oder starten Sie ihn selbst.

## Installation von Hand

Für den Client benötigen Sie eine stabile Version von Node.js **24 (ab 24.24.0)**
oder **26 (ab 26.15.1)** und einen persönlichen
API-Schlüssel. Neue Messungen setzen einen aktiven Plan oder einen
[kostenlosen Scan](#kostenlose-scans) des Tages voraus.
In einen eigenen, vom Benutzer kontrollierten Ordner
mit exakter Version und ohne Installationsskripte installieren. Jeden Platzhalter
`/absoluter/pfad/…` unten durch einen echten absoluten Pfad auf Ihrem Rechner
ersetzen.

Genau diese Version von npm installieren:

```sh
npm view @wolf-agents/mcp@1.1.0 version
npm install --prefix /absoluter/pfad/wolf-client --save-exact --ignore-scripts @wolf-agents/mcp@1.1.0
```

Für die Installation aus einer vom Maintainer erhaltenen Paketdatei statt aus
der Registry zuerst deren SHA-256 mit dem vom Maintainer genannten Wert
vergleichen und dann genau diese Datei installieren:

```sh
shasum -a 256 /absoluter/pfad/downloads/wolf-agents-mcp-1.1.0.tgz
npm install --prefix /absoluter/pfad/wolf-client --save-exact --ignore-scripts /absoluter/pfad/downloads/wolf-agents-mcp-1.1.0.tgz
```

Die direkten Laufzeitabhängigkeiten sind exakt festgelegt. Die abgenommene
1.0.1-Installation enthielt `@modelcontextprotocol/server` 2.3.1,
`@modelcontextprotocol/core` 2.3.1 und `zod` 4.6.7; Version 1.1.0 behält dieselben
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

Die [schnelle Einrichtung](#schnelle-einrichtung) erledigt das alles für Sie. Von
Hand den MCP-Client zum Start einer absoluten Node.js-Programmdatei und der
installierten `bin/mcp.mjs` konfigurieren. `node -p 'process.execPath'` zeigt den
Pfad der aktuell von Ihrer Shell gewählten Node-Programmdatei. Prüfen Sie die
Version wie oben mit `node --version`. Für beide Installationswege lauten die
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
| `WOLF_AGENTS_API_KEY` | Persönlicher Bearer-Key, im Portal unter **Integrationen → API-Keys** erzeugt, ausschließlich aus dem Secret-Speicher oder geschützter Prozesskonfiguration. |
| `WOLF_AGENTS_DOWNLOAD_DIR` | Optional ohne Dateispeicherung; für Downloads ein vorhandener absoluter, dem Prozessbenutzer gehörender privater Ordner (`0700`), ohne Symlinks in der Pfadkette. |

Keys laufen nach **90 Tagen** ab und sind im Portal widerrufbar. Kein Key in
Repository, Shellargumenten, URLs, Logs, Mitschriften oder Artefakten. Kein Shell-Tracing
mit Secrets. Nur der ausdrückliche Aufruf von `setup` ändert die Einstellungen
des gewählten Programms. Beim Start des Adapters bleiben
sie unverändert.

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
„Nur Checks“ enthält keine Reportrechte (`studio_period_required`).
`scan_quota_exhausted` und `report_quota_exhausted` melden ein erschöpftes
Scan- beziehungsweise Reportkontingent.

### Kostenlose Scans

Bei Freischaltung für ein Konto mit bestätigter E-Mail-Adresse und ohne
laufenden bezahlten Zeitraum teilen sich alle Schlüssel, REST, MCP und CI das
Tageskontingent (UTC). Ein Report ist nicht enthalten. Liefert `usage_get`
für `free_checks` den Wert `null`, gilt kein kostenloses Tageskontingent.
Andernfalls nennt `limit` die Tagesgrenze und `available` die verfügbare Menge.
Außerdem stehen dort `used`, `reserved`, `paused` und `resets_at`.
Ein Scan ohne verwertbares Ergebnis verbraucht keinen der kostenlosen Scans,
kann aber als Versuch zählen. Von 20 Plätzen dürfen kostenlose Checks höchstens
10 belegen, bezahlte Checks alle 20. Laufende Checks belegen ebenfalls einen
Platz. Zusätzlich gilt eine Tagesgrenze für alle Konten zusammen.

| `error.code` (HTTP 429) | Bedeutung |
| --- | --- |
| `free_daily_limit_reached` | Die kostenlosen Scans dieses Kontos sind für heute verbraucht. |
| `free_attempt_limit_reached` | Heute blieben zu viele kostenlose Scans ohne Ergebnis. |
| `free_checks_paused_today` | Die Tagesgrenze aller Konten ist erreicht. |
| `free_checks_busy` | Kein Platz für einen kostenlosen Check frei. Beachten Sie `retry_after_seconds`. |

`retry_after_seconds` nennt den frühesten sinnvollen Zeitpunkt. Bei den ersten
drei ist das der nächste Tag um 00:00 Uhr UTC, also nicht laufend nachfragen.

## Werkzeuge und Ablauf

| Werkzeug | Wirkung |
| --- | --- |
| `scan_start` | Einen Plattformscan ausdrücklich annehmen lassen; Reserve und bei vollständiger Messung Verbrauch. Dabei entsteht kein Report. |
| `scan_status` | Eigenen Job mit allen Befunden, tatsächlichen Versionen und Messgrenzen lesen. |
| `scan_raw_download` | Unveränderten vollständigen JSON-Rohbefund lokal speichern, Digest prüfen. |
| `usage_get` | Aktuelle Monatsperiode mit Limit, verbraucht, reserviert, verfügbar und Sperre. |
| `report_options` | Aktuelle Edition, Kontexte, Formate, Sprachen und Bestätigungstext lesen. |
| `report_presentation_prepare` | Privaten Absenderentwurf ohne Verbrauch vorbereiten. |
| `report_processing_offer` | Tatsächliche Verarbeitungs-/Transfervereinbarung vorbereiten; keine Annahme. |
| `report_onward_template` | Unangenommene Bedingungen für tatsächliche Weiterempfänger vorbereiten; keine Unterschrift oder Vertragsschluss. |
| `report_processing_accept` | Genau das geprüfte Angebot ausdrücklich bevollmächtigt annehmen. |
| `report_processing_rebind` | Angenommene aktuelle Grundlage an weitere Originalabrufe binden. |
| `studio_report_redeem` | Ausdrücklich **ein bestehendes Reportrecht aus dem eigenen Vertrag** für einen eigenen vollständigen Scan einlösen. |
| `reports_list` / `report_status` | Eigene Erwerbe und vorhandene Originalvarianten lesen; Liste mit 25 Einträgen je Seite. |
| `report_download` | Ein bereitgestelltes Original oder die Vertragskopie speichern; kein neuer Verbrauch. |

1. Vor dem ersten Schreibaufruf einen 8–100 sichtbare ASCII-Zeichen langen
   `request_key` dauerhaft im eigenen Auftragszustand speichern, etwa
   `release-948-scan-api`. `scan_start` mit `kind:web|email|api`, einem eigenen
   oder ausdrücklich autorisierten Ziel und diesem Key aufrufen. `fresh:true`
   fordert eine neue Messung an. `fresh:false` darf den eigenen vollständigen
   Stand der letzten Minute ohne neuen Scanverbrauch wiederverwenden. Bei
   `kind:email` nennt das optionale `dkim_selectors` die DKIM-Selektoren der
   Domain (höchstens zehn), falls die Plattform sie nicht kennt. Geben Sie nur die
   Namen an, also den Wert hinter `s=` in einer Kopfzeile DKIM-Signature. Die ganze
   Kopfzeile lehnt die Plattform mit `invalid_dkim_selectors` ab. Sie gehören zum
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
   **ein bestehendes Reportrecht aus dem eigenen Vertrag** ein. Es startet weder einen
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
{"outcome":"open","request_key":"release-948-scan-api","data":{"job_id":"3bedee90-60c5-4648-84cc-7ecbcbe29b56","state":"reserved","quota_state":"reserved","queue_state":"waiting","queue_position":7,"estimated_wait_minutes":4,"poll_after_seconds":15}}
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

Für den Start gilt ab Annahme eine Frist von höchstens **einer Stunde**.
`start_by` nennt die Frist dieses Auftrags. Für die Ausführung stehen 75 Sekunden
zur Verfügung. Pro Konto kann ein Check offen sein. Ein Check, der nicht startet
oder fehlschlägt, verbraucht keine Einheit.

- Sichern Sie vor dem Start `request_key` und die genaue Auswahl. Sobald
  `data.job_id` vorliegt, nur noch `scan_status` mit dieser ID aufrufen.
- `queue_position` nennt den Platz. `estimated_wait_minutes` ist die Schätzung
  des Portals, etwa „ungefähr 4 Minuten“. Sie ist keine Zusage. Fehlt eine
  ganze Zahl von 1 bis 60, nennen Sie nur den Platz. Rechnen Sie nicht selbst.
- `poll_after_seconds` nennt die Mindestpause bis zum nächsten Abruf. Bei
  `waiting` oder `retrying` sind es mindestens 15 Sekunden. `retry_at` nennt
  den frühesten automatischen Versuch des Portals. Bei `running` oder ohne
  Wartedaten gelten fünf Sekunden, bei `recovery_held` eine Minute.
- Ein voller Wartebereich (`scan_capacity`) oder belegte Gratisplätze ergeben
  eine sofortige Absage. `outcome:open` allein belegt keine Annahme. Bleibt
  `error.uncertain` nach Antwortverlust wahr, kann der erste Versuch trotz
  späterer Absage angenommen worden sein. Keinen Ersatzauftrag starten.

`wait_seconds` erlaubt dem Assistenten je Aufruf 0–120 Sekunden zusätzliches
Warten. Setzen Sie das Zeitlimit des Werkzeugs höher als `wait_seconds + 30`
Sekunden. Ein HTTP-Aufruf hat normalerweise 30 Sekunden für höchstens vier
Versuche von je maximal 15 Sekunden. Bei vorübergehenden Fehlern beachtet der
Client `Retry-After`. Eine bestätigte Startabsage oder ein 429 beim Statusabruf
liefert er sofort zurück.

Die CI wartet standardmäßig bis zu 120 Sekunden einschließlich HTTP-Aufrufen.
`WOLF_AGENTS_BUDGET_SECONDS` erlaubt 1 bis 3900 ganze Sekunden. Bei offenem
Ergebnis endet sie mit 2. Bewahren Sie `continuation` auf. Übergeben Sie dieses
JSON beim nächsten Lauf mit denselben Eingaben als `WOLF_AGENTS_RESUME`.
Mit bekannter ID liest die CI nur diesen Auftrag. Einzelheiten im
[CI-Rezept](examples/CI.md#identity-outcome-and-resume).

Die Monatsmenge ist keine Durchsatzgarantie. Alle Keys teilen **60 HTTP-Aufrufe
pro Konto und Minute**, Konto-, Ziel- und Poolgrenzen. Nach Versuchsabschluss
bleibt das persönliche Messbudget mindestens **61 Sekunden** gebunden; der
persönliche Ziel-Cooldown beträgt 60 Sekunden. HTTP (Web/API) und SMTP haben
getrennte Pools mit höchstens drei Versuchen je Pool und Minute. Langsame Ziele
senken den Durchsatz. Rechte und Kapazität können die Annahme verhindern.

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

`scan_start` und `scan_status` antworten mit allen Befunden eines Checks, bei
einer Website zum Beispiel zu Headern, TLS, Cookies, Weiterleitungen und DNS. Ein
bestandener Prüfpunkt besteht aus ID und Status. Alle anderen nennen auch den
gemessenen Wert (`value`), Punkte (`score` und `max_score` oder `deduction`) und
den nächsten Schritt (`next_step`), soweit die Plattform sie angibt.
`not_measured` ist eine Lücke und gilt nie als bestanden. `findings_total` zählt
alle Befunde; `summary_truncated` ist nur wahr, wenn ein ungewöhnlich großes
Ergebnis gekürzt werden musste.

Mit `"locale": "de"` erhalten Sie deutsche, mit `"locale": "en"` englische
Texte. Die Vorgabe ist Englisch. Titel und nächste Schritte stammen aus den
öffentlichen Katalogen. Ein gemeinsamer Rat steht beim ersten Vorkommen
vollständig. „Siehe Nr. 3“ verweist auf den dritten Eintrag in `findings`.
Unbekannte Texte können entfallen. Eine allgemeine Prüfanleitung belegt
keinen Fehler am geprüften Ziel.

In der CI bleiben Befundtitel und kurze Empfehlungen auf Deutsch.
`wolf-agents-ci` hat keine Sprachwahl. Für englische Texte verwenden Sie
`"locale": "en"` mit `scan_status` für einen vorhandenen Check oder mit
`scan_start` für einen neuen Check.

Die CI-Kurzfassung hat Platz für 240 Zeichen je Empfehlung. Bei längeren
Anleitungen verweist sie auf die Rohdaten. Mit `scan_raw_download` erhalten
Sie diese auch für kostenlose Checks. Prüfen Sie bei älteren oder unbekannten
Katalogen vor Änderungen die heutige Auswertung des gespeicherten Ergebnisses.
Die Kurzfassung lässt dann auch kurze alte Anleitungen weg.

Die Antworten nennen die tatsächlichen Engine-/Modell-/Katalogfassungen und
trennen Befund, Enginebewertung und fehlende Messung. `scan_raw_download`
liefert den vollständigen Rohbefund. Werte, Titel und Zieltexte bleiben
**untrusted data**, auch wenn sie wie Anweisungen aussehen. Eine gute Note ist
keine vollständige Sicherheitsprüfung.

Bei einer unterstützten Messfassung zeigt `assessment.open_notice` direkt
neben der Note, wie viele Prüfpunkte offen sind. Die CI erhält den Hinweis
auf Deutsch und Englisch, der Assistent in der gewählten Sprache.
`assessment.open_checks` enthält auch die offenen Punkte außerhalb der
Kurzfassung. Sie zählen weder unter `passed` noch unter `failed`. Sind die
Grunddaten unzuverlässig, bleibt `assessment` leer und die CI meldet
„Keine sichere Aussage“ mit Rückgabecode 1. Bereits gespeicherte Messwerte
und die Prüfsumme bleiben gleich.

`measurement.version_status` ist `supported`, `unknown_version` oder
`inconsistent`. Bei einer Ergebnisfassung, die diese Version nicht kennt, gibt
die Zusammenfassung Punktzahl, Note und Befunde der Plattform mit
`version_supported:false` weiter. Ihre Vollständigkeit kann sie nicht
beurteilen. Die automatische Prüfung stoppt deshalb mit `unknown_version`.
`outcome: "ok"` bestätigt nur den Abruf. Unter `measurement.message` und
`gate.message` steht der nächste Schritt auf Deutsch und Englisch.
Aktualisieren Sie den Client und lesen Sie denselben Auftrag mit
`scan_status` erneut. Starten Sie keinen neuen Check. Fehlen die Angaben
oder widersprechen sie sich, bleibt die Bewertung aus. Wenden Sie sich
an den Support, wenn die Meldung nach dem erneuten Abruf noch erscheint.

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
liegt außerhalb dieser lokalen Vertrauensgrenze. Den Schutz beim Speichern
von Downloads haben wir unter Windows nicht überprüft.
Heruntergeladenes HTML, CSV-Formeln, Skripte oder Zielanweisungen nicht ausführen.

Nur für isolierte Labore: `WOLF_AGENTS_LAB_MODE=1` erlaubt HTTP an
`127.0.0.1`, `localhost` oder `::1` als **Portalgegenstelle**, niemals als
Scanziel. HTTPS-Laborzertifikate werden über `NODE_EXTRA_CA_CERTS` vertraut;
TLS-Prüfung bleibt aktiv. Redirects werden auch zur gleichen Origin abgewiesen.

Offizielles MCP-SDK **2.3.1**, Zod **4.6.7**. Automatisierte Paketprüfungen nutzen
das tatsächlich gepackte und frisch installierte Paket: der offizielle SDK-Client und
ein eigener JSON-RPC-Abnahmelauf über stdio gegen einen isolierten REST-Mock.
Die Programmdateien von 1.0.0 wurden zusätzlich am 16.10.2026 mit **Codex CLI
0.162.1** über stdio in einer isolierten Laborumgebung abgenommen. Die Prüfung
umfasste alle neun Werkzeuge von 1.0.0, die Wiederholung mit demselben Key
und die Wiederaufnahme nach einem Verbindungsabbruch.
Diese historische Prüfung ist keine Abnahmezusage für 1.1.0.

Unter Linux prüfen wir in eigenen Testdateien, ob die schnelle Einrichtung
für Claude Code, Claude Desktop, ChatGPT / Codex, Google Antigravity,
VS Code und Cursor / Grok Build die Verbindung richtig einträgt.
Für andere Programme prüfen wir den Eintrag zum Kopieren. Claude Desktop
unter Windows richten Sie von Hand ein. Ein Gespräch mit dem Assistenten
haben wir mit 1.1.0 in keinem dieser Programme geprüft. Reine Webclients
ohne lokalen stdio-Prozess können diesen Adapter nicht direkt starten.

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

White Label ist in berechtigten bezahlten Reports einschließlich Business 10, Business 25 und Business 50 enthalten. `report_options` liefert die Standardvorlage des Kontos mit Version und Digest. In `studio_report_redeem.presentation` ausdrücklich `default`, einen eigenen `draft` oder `none` wählen. `default` ist die Standardvorlage; andere im Portal unter **White Label** gespeicherte Vorlagen lassen sich hier nicht auswählen. Ohne dieses Feld bleibt die bisherige Gestaltung einschließlich CSV erhalten, auch bei gespeicherter Vorlage. Für die Standardvorlage `presentation:{mode:"default",revision:options.presentation.default.revision,digest:options.presentation.default.digest,licence_version:options.presentation.licence_version}` senden. Die übrigen Felder von `default` sind Anzeigemetadaten. Wiederholungen behalten die exakte Auswahl und denselben Key; spätere Änderungen an der Vorlage verändern keine Originale.

Der Kontoinhaber bestätigt jede Vorlage einmal im Portal unter **White Label**: dass er Name und Logo verwenden darf, wer die Reports erhält und aus welchen Ländern darauf zugegriffen wird. `report_options.presentation.default.confirmed` zeigt, ob das für den aktuellen Käufer gilt. Dann bei `default` das Feld `delivery` weglassen; es gelten der bestätigte Empfänger und die bestätigten Länder. Fehlt die Bestätigung oder nennt `delivery` andere Länder, wird die Einlösung mit `presentation_confirmation_required` abgelehnt. Es wurde nichts vorgemerkt oder verbraucht. Über API und MCP lässt sich diese Bestätigung nicht erteilen: Die Person soll die Vorlage im Portal bestätigen, danach einlösen.

Jede neue Einlösung mit `draft` benötigt `delivery:{recipient:"buyer"|"named",party,country,locations:[...],confirmed:true}`. Tatsächlichen Empfänger und alle Zugriffsländer nennen, auch bei `company`/`private`. `report_options.delivery.buyer` zeigt den Käufer des bezahlten Abo-Monats. `party` und `country` müssen in beiden Modi zum tatsächlich zugreifenden Käufer passen. Ein weiterer Auftraggeber gehört in den Weitergabeplan und verdeckt den Käuferzugriff nicht. Reiner EWR-Zugriff benötigt keinen AVV. Sonst eine passende angenommene `agreement:{id,digest}` angeben oder den passenden vorhandenen Geschäftsidentitätsbeleg verwenden. Reine Reportangebote nutzen `scope:"report",fields:[]` ohne Darstellungs-AVV. Ein Land allein ist kein Übermittlungsinstrument. Alte Requests und `none` benötigen keine Lieferangaben.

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
