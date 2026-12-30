// What setup says. Every sentence is one that may stand in the log of an
// assistant, so none carries a key, a file content or a system message.
const portal = 'https://app.wolf-agents.com/portal/mcp';
// The same settings to copy, for everybody whose file this command does not touch.
const byHand = `${portal}?client={name}#by-hand`;

const english = {
  choose: 'Which program do you want to connect?',
  number: 'Number (1–{count}):',
  paste: 'Paste the API key for {program} and press Enter. You will not see it:',
  incomplete: 'This is not a complete API key. Create a new one in the portal if yours does not contain “wolfagents_”. Copy the entire key and paste it here:',
  copy: `Now create and copy your API key in the portal: ${portal}\nThis command picks it up by itself. It waits up to {time}.{stop}`,
  stop: 'Ctrl+C cancels.',
  minutes: '{count} minutes',
  seconds: '{count} seconds',
  another: 'Copy the new key now.',
  slow: 'This takes longer than usual. The command is still checking.',
  hidden_instead: `There is no clipboard here that this command can read{tools}. So copy your API key in the portal and paste it here yourself: ${portal}`,
  done: 'Done. The API key is entered in {program}. Now quit {program} completely and open it again.',
  done_closed: 'Done. The API key is entered in {program}. You can open {program} now.',
  place: 'The entry is in this file: {file}',
  target: 'The API key goes into this file: {file}',
  own_target: 'The API key goes into this file, because {variable} names another place than usual: {file}',
  withdrawn: 'The API key is no longer in the clipboard, so it was not entered.',
  yes: 'y',
  no: 'n',
  no_checks: 'This API key may not start checks. It lacks the permission “Start checks and read their results”. Please copy another one. If you want to enter exactly this one, run the command yourself in a terminal.',
  no_checks_question: 'This API key may not start checks. It lacks the permission “Start checks and read their results”.{replaces} Enter it all the same? (y/n)',
  replaces: 'It would take the place of the API key that {program} has now.',
  replace_question: 'There was already an API key in the clipboard before this command waited for one.{account} {program} has another API key. Replace it with the copied one? (y/n)',
  copied_before: 'There was already an API key in the clipboard before this command waited for one.{account} {program} has another API key, which may still work. So nothing was replaced. Copy something else first. Then run the same command again and copy the right API key when it asks for it.',
  found_early: 'The API key that you had copied before was entered.{account} For another one, copy it in the portal and run the command again.',
  plan_api: 'Checks only',
  account_plan: 'Its account: plan {plan}, {used} of {limit} checks used in this period.',
  account_free: 'Its account: no plan, {left} of {limit} free checks left today.',
  own_projects: 'Projects of {program} with an entry “wolf-agents” of their own: {count}. The existing entry still applies there. Check that it belongs to Wolf-Agents. Only if it does and the new key should apply there, remove the old entry in that project folder with this command:\nclaude mcp remove wolf-agents --scope local',
  running: '{program} is running and would write its older settings over the new entry. Quit it completely, on a Mac with Cmd+Q, on Linux also in the system tray. This command then goes on by itself. It waits up to {time}.\nIf {program} itself runs this command, run this in your own terminal instead:\n{command} --program {name}',
  entered_no_checks: 'The API key is entered in {program}. It may not start checks. Now quit {program} completely and open it again.',
  entered_missing: 'The API key is entered, but {program} was not found on this computer: {file}\nIf it is not installed yet, install it and open it. If you use it on another computer, run this command there.',
  entered_off: 'The API key is entered, but the entry “wolf-agents” is switched off in this file: {file}\nSwitch it on again in {program}. Then quit {program} completely and open it again.',
  entered_limited: 'The API key is entered, but the entry “wolf-agents” may not use all three tools for checks: {file}\nAllow usage_get, scan_start and scan_status in {program}. Then quit {program} completely and open it again.',
  other_name: 'Other program',
  key_placeholder: 'YOURKEY',
  other_entry: `MCP is now on your computer. No settings were changed. Add this to the settings of your program:

{entry}

If the file already has “mcpServers”, add only “wolf-agents” there. If your program asks for each value, use these:
{values}

Put your API key in the place of YOURKEY yourself, never in a chat: ${portal}?client=other#api-key
Then quit your program completely and open it again.`,
  other_network: 'Your network needs these variables as well. Add them to “env”, with the same values as in your terminal: {names}',
  other_clipboard: 'For another program this command enters no API key. It shows you the entry instead. Run it without --key-from-clipboard:\n{command} --program other',
  maybe_running: 'This command could not tell whether {program} is running. If “wolf-agents” is missing after the restart, quit {program} completely and run the command again.',
  pasted: 'If you copied the API key, it is still in the clipboard. Copy something else to replace it.',
  network_kept: 'The settings for your company network are now in this file as well, because {program} does not know those of your terminal: {file}',
  network_old: 'The entry still has older settings for a network, which your terminal does not use: {names}\nIf {program} does not reach Wolf-Agents, delete them in this file: {file}',
  left_behind: 'A copy of your settings with an API key could not be deleted. Please delete it yourself. The next run tries again as well:\n{files}',
  clipboard_ready: 'The API key is still in the clipboard. The next attempt finds it there.',
  clipboard_kept: 'The API key is still in the clipboard. Copy something else to replace it.',
  clipboard_unknown: 'This command could not tell whether the API key is still in the clipboard. Copy something else to replace it.',
  clipboard_unread: 'The clipboard could not be read. Run the same command again, or run this in a terminal and paste the API key there:\n{command} --program {name}',
  changed: 'The API key is already entered in this file: {file}\nIf this is the right file, run the same command again. Otherwise revoke the key under “API keys” in the portal. This ends access for all programs using it.',
  unchanged: 'No settings were changed.',
  usage: 'Usage: {command} [--program <name>] [--key-from-clipboard]\nPrograms: {programs}',
  help: `Usage: {command} [--program <name>] [--key-from-clipboard]

Connects one program on this computer with your Wolf-Agents account.

  --program <name>        One of: {programs}
                          Without it, the command lets you choose.
                          "other" shows the entry and changes no settings.
  --key-from-clipboard    Takes the API key that you copy while the command waits,
                          up to {longest} in your own terminal and up to
                          {short} when an assistant runs it.
                          Without it, the command asks for the key and hides it.
  --help                  Shows this text.

It needs stable Node.js 24.24.0 or later in 24, or 26.15.1 or later in 26. Connect Claude Desktop on Windows by hand.
Exit code 0: finished, the text says what was done. 1: something has to be done
first, the text says what. 2: no settings were changed, run the command again.

Portal: ${portal}`,
  key_in_command: 'Never write an API key into a command. This one may now be in your command history. Revoke it under “API keys” in the portal. Create a new key and update each program that used the old one.',
  node: 'This is Node.js {version}. Use a stable release of Node.js 24 (at least 24.24.0) or 26 (at least 26.15.1). If other projects need your version, keep it and add a supported one with nvm or fnm. Otherwise get Node.js from https://nodejs.org/en/download. Open a new terminal, check with node --version and try again. If your assistant still uses the old version, run setup again.',
  root: 'Run this command as yourself, without sudo. It needs no administrator. Otherwise your program could no longer change its own settings.',
  no_program: 'Name the program, for example --program claude-code. Programs: {programs}',
  no_terminal: 'The hidden input needs a terminal of its own. Run this command in your terminal, or add --key-from-clipboard.',
  no_clipboard: 'There is no clipboard here that this command can read{tools}. Run this in your own terminal instead and paste the API key there:\n{command} --program {name}',
  no_key: 'No API key was copied within {time} that the command could use. If yours does not contain “wolfagents_”, create a new one in the portal. Run the same command again and copy the entire key while it waits.\nOn another computer, over SSH or in a container the command cannot see your clipboard. Then run this in your own terminal and paste the key there:\n{command} --program {name}',
  no_other_key: 'No API key was copied in this time that could be entered. Create a new one in the portal. Then run the same command again and copy the new one while it waits.',
  permission_unknown: 'app.wolf-agents.com did not say whether this API key may start checks. So it was not entered. Wait a minute and run the same command again.',
  key_invalid: 'This API key is not valid. It may have expired or been deleted. Create a new key in the portal.',
  key_forbidden: 'The portal refused access. Check that your account is active and your email is confirmed. Create an API key in the portal with permission to start checks.',
  desktop_windows: `Claude Desktop on Windows reads a different file depending on how it was installed. So this command enters nothing there. Connect Claude Code instead; that entry also applies in Claude Desktop under “Code”:\n{command} --program claude-code\nOr enter Wolf-Agents by hand: ${byHand}`,
  still_running: '{program} is still running and would write its older settings over the new entry. Quit it completely and run the same command again.',
  too_slow: `Windows did not answer in time, so the command stopped. Run the same command again, or enter Wolf-Agents by hand: ${byHand}`,
  too_many: 'Too many requests at the moment. Wait a minute and run the same command again.',
  proxy_address: 'http://proxy.example:8080',
  proxy: 'Your network uses a proxy that Node.js does not use by itself. Run the command like this:\n{withProxy}',
  certificate_file: '/path/to/company.pem',
  certificate: 'Your network replaces the certificate of app.wolf-agents.com with one that Node.js does not trust. That is usual in companies with their own certificates. If yours is one, run the command like this, so that Node.js trusts what your computer trusts:\n{withSystem}',
  certificate_missing: 'Your network replaces the certificate of app.wolf-agents.com, and this computer does not trust the new one either. Ask your administrator for the company certificate as a file and run the command like this:\n{withFile}',
  unreachable: 'The API key could not be checked, because app.wolf-agents.com cannot be reached at the moment. Try again later. In a protected environment of an assistant, allow this command to use the network.',
  tls: 'The check of certificates is switched off here (NODE_TLS_REJECT_UNAUTHORIZED). Switch it on again first.',
  file_format: `This command cannot change this file safely: {file}\nCheck whether {program} itself can still read it. An unusual older entry “wolf-agents” may also be the reason. Or enter Wolf-Agents by hand: ${byHand}`,
  entry_tls: 'The older entry “wolf-agents” switches off the check of certificates (NODE_TLS_REJECT_UNAUTHORIZED): {file}\nWolf-Agents does not start that way. Delete this line from the entry and run the command again.',
  entry_foreign: `This file already has an entry “wolf-agents” that starts something else: {file}\nThis command does not change it. Find out first what it belongs to. You can also enter Wolf-Agents by hand under another name: ${byHand}`,
  place_relative: '{variable} does not name a full path. Which folder it means depends on where {program} starts. Put the full path there and run the command again.',
  file_system: `This drive cannot safely update the file: {file}\nUse a drive that protects your private files. Only then follow the manual steps: ${byHand}`,
  file_link: `{program} reaches its settings through a link: {file}\nThe target may be shared or public. Ask your administrator to check the location. Only use the manual steps with a private file: ${byHand}`,
  file_open: `Other people could read this file: {file}\nKeep the file and its folder private. Only you, the system and administrators should have access. Once this is fixed, run the same command again or follow these steps: ${byHand}`,
  rights_unknown: `Windows could not confirm who can read this file: {file}\nAsk your administrator to check the permissions. Only when the file and its folder are private, run the same command again or follow these steps: ${byHand}`,
  file_protected: 'This file is write-protected: {file}\nCheck whether you may change it and whether it is private. Only then allow changes and run the same command again. If in doubt, ask your administrator.',
  file_busy: 'This file keeps changing. Quit {program} and run the command again: {file}',
  file_access: 'No permission to write here: {file}\nRun the same command again as yourself in your own terminal. If this keeps happening, ask your administrator to check your write permissions.',
  failed: 'Setup could not finish ({code}). Check for free disk space and permission to save files. Then run the same command again. If you need help, share only the error code.',
  cancelled: 'Cancelled.',
  resume: 'To resume, run the same command again.',
};

const german = {
  choose: 'Welches Programm möchten Sie verbinden?',
  number: 'Nummer (1–{count}):',
  paste: 'API-Key für {program} einfügen und Enter drücken. Sie sehen ihn dabei nicht:',
  incomplete: 'Das ist kein vollständiger API-Key. Fehlt „wolfagents_“, erstellen Sie im Portal einen neuen. Kopieren Sie den ganzen Key und fügen Sie ihn hier ein:',
  copy: `Erstellen und kopieren Sie jetzt im Portal Ihren API-Key: ${portal}\nDer Befehl holt ihn sich selbst. Er wartet bis zu {time}.{stop}`,
  stop: 'Mit Strg+C brechen Sie ab.',
  minutes: '{count} Minuten',
  seconds: '{count} Sekunden',
  another: 'Kopieren Sie jetzt den neuen Key.',
  slow: 'Das dauert länger als sonst. Der Befehl prüft noch.',
  hidden_instead: `Hier gibt es keine Zwischenablage, die dieser Befehl lesen kann{tools}. Kopieren Sie Ihren API-Key deshalb im Portal und fügen Sie ihn hier selbst ein: ${portal}`,
  done: 'Fertig. Der API-Key ist in {program} eingetragen. Beenden Sie {program} jetzt ganz und öffnen Sie es neu.',
  done_closed: 'Fertig. Der API-Key ist in {program} eingetragen. Sie können {program} jetzt öffnen.',
  place: 'Der Eintrag steht in dieser Datei: {file}',
  target: 'Der API-Key kommt in diese Datei: {file}',
  own_target: 'Der API-Key kommt in diese Datei, weil {variable} einen anderen Ort als üblich nennt: {file}',
  withdrawn: 'Der API-Key liegt nicht mehr in der Zwischenablage. Er wurde deshalb nicht eingetragen.',
  yes: 'j',
  no: 'n',
  no_checks: 'Dieser API-Key darf keine Checks starten. Ihm fehlt das Recht „Checks starten und Ergebnisse lesen“. Bitte kopieren Sie einen anderen. Möchten Sie genau diesen eintragen, starten Sie den Befehl selbst in einem Terminal.',
  no_checks_question: 'Dieser API-Key darf keine Checks starten. Ihm fehlt das Recht „Checks starten und Ergebnisse lesen“.{replaces} Trotzdem eintragen? (j/n)',
  replaces: 'Er würde den API-Key ersetzen, den {program} jetzt hat.',
  replace_question: 'In der Zwischenablage lag schon ein API-Key, bevor der Befehl darauf gewartet hat.{account} {program} hat einen anderen API-Key. Durch den kopierten ersetzen? (j/n)',
  copied_before: 'In der Zwischenablage lag schon ein API-Key, bevor der Befehl darauf gewartet hat.{account} {program} hat einen anderen API-Key, der vielleicht noch gilt. Deshalb wurde nichts ersetzt. Kopieren Sie zuerst etwas anderes. Starten Sie dann denselben Befehl noch einmal und kopieren Sie den richtigen API-Key, wenn er danach fragt.',
  found_early: 'Eingetragen wurde der API-Key, den Sie vorher kopiert hatten.{account} Möchten Sie einen anderen, kopieren Sie ihn im Portal und starten Sie den Befehl noch einmal.',
  plan_api: 'Nur Checks',
  account_plan: 'Sein Konto: Plan {plan}, {used} von {limit} Checks in diesem Zeitraum verbraucht.',
  account_free: 'Sein Konto: kein Plan, heute noch {left} von {limit} kostenlosen Checks frei.',
  own_projects: 'Projekte von {program} mit einem eigenen Eintrag „wolf-agents“: {count}. Dort gilt der bisherige Eintrag weiter. Prüfen Sie zuerst, ob er zu Wolf-Agents gehört. Nur dann und wenn der neue Key dort gelten soll, entfernen Sie den alten Eintrag im jeweiligen Projektordner mit diesem Befehl:\nclaude mcp remove wolf-agents --scope local',
  running: '{program} läuft gerade und würde den neuen Eintrag mit seinen älteren Einstellungen überschreiben. Beenden Sie es ganz, am Mac mit Cmd+Q, unter Linux auch im Infobereich. Der Befehl macht dann von selbst weiter. Er wartet bis zu {time}.\nFührt {program} selbst diesen Befehl aus, starten Sie stattdessen diesen in Ihrem eigenen Terminal:\n{command} --program {name}',
  entered_no_checks: 'Der API-Key ist in {program} eingetragen. Checks starten darf er nicht. Beenden Sie {program} jetzt ganz und öffnen Sie es neu.',
  entered_missing: 'Der API-Key ist eingetragen, aber {program} wurde auf diesem Computer nicht gefunden: {file}\nIst es noch nicht installiert, installieren und öffnen Sie es. Nutzen Sie es auf einem anderen Computer, starten Sie den Befehl dort.',
  entered_off: 'Der API-Key ist eingetragen, aber der Eintrag „wolf-agents“ ist in dieser Datei abgeschaltet: {file}\nSchalten Sie ihn in {program} wieder ein. Beenden Sie {program} danach ganz und öffnen Sie es neu.',
  entered_limited: 'Der API-Key ist eingetragen, aber der Eintrag „wolf-agents“ darf nicht alle drei Werkzeuge für Checks benutzen: {file}\nErlauben Sie in {program} usage_get, scan_start und scan_status. Beenden Sie {program} danach ganz und öffnen Sie es neu.',
  other_name: 'Anderes Programm',
  key_placeholder: 'IHR-KEY',
  other_entry: `MCP liegt jetzt auf Ihrem Computer. Es wurden keine Einstellungen geändert. Ergänzen Sie dies in den Einstellungen Ihres Programms:

{entry}

Hat die Datei schon „mcpServers“, ergänzen Sie dort nur „wolf-agents“. Fragt Ihr Programm die Werte einzeln ab, nehmen Sie diese:
{values}

Setzen Sie Ihren API-Key selbst an die Stelle von IHR-KEY, nie in einen Chat: ${portal}?client=other#api-key
Beenden Sie Ihr Programm danach ganz und öffnen Sie es neu.`,
  other_network: 'Ihr Netz braucht zusätzlich diese Variablen. Ergänzen Sie sie unter „env“, mit denselben Werten wie in Ihrem Terminal: {names}',
  other_clipboard: 'Für ein anderes Programm trägt der Befehl keinen API-Key ein. Er zeigt Ihnen stattdessen den Eintrag. Starten Sie ihn ohne --key-from-clipboard:\n{command} --program other',
  maybe_running: 'Ob {program} gerade läuft, konnte der Befehl nicht feststellen. Fehlt „wolf-agents“ nach dem Neustart, beenden Sie {program} ganz und starten Sie den Befehl noch einmal.',
  pasted: 'Haben Sie den API-Key kopiert, liegt er noch in der Zwischenablage. Kopieren Sie etwas anderes, damit er dort verschwindet.',
  network_kept: 'Die Einstellungen für Ihr Firmennetz stehen jetzt auch in dieser Datei, weil {program} die Ihres Terminals nicht kennt: {file}',
  network_old: 'Im Eintrag stehen noch ältere Einstellungen für ein Netz, die Ihr Terminal nicht benutzt: {names}\nErreicht {program} Wolf-Agents nicht, löschen Sie sie in dieser Datei: {file}',
  left_behind: 'Eine Kopie Ihrer Einstellungen mit einem API-Key ließ sich nicht löschen. Löschen Sie sie bitte selbst. Auch der nächste Lauf versucht es noch einmal:\n{files}',
  clipboard_ready: 'Der API-Key liegt noch in der Zwischenablage. Der nächste Versuch findet ihn dort.',
  clipboard_kept: 'Der API-Key liegt noch in der Zwischenablage. Kopieren Sie etwas anderes, damit er dort verschwindet.',
  clipboard_unknown: 'Ob der API-Key noch in der Zwischenablage liegt, ließ sich nicht feststellen. Kopieren Sie etwas anderes, damit er dort verschwindet.',
  clipboard_unread: 'Die Zwischenablage ließ sich nicht lesen. Starten Sie denselben Befehl noch einmal. Oder starten Sie diesen in einem Terminal und fügen Sie den API-Key dort ein:\n{command} --program {name}',
  changed: 'Der API-Key steht schon in dieser Datei: {file}\nIst es die richtige Datei, starten Sie denselben Befehl noch einmal. Andernfalls sperren Sie den Key im Portal unter „API-Keys“. Dann verlieren alle Programme mit diesem Key den Zugang.',
  unchanged: 'Es wurden keine Einstellungen geändert.',
  usage: 'Aufruf: {command} [--program <Name>] [--key-from-clipboard]\nProgramme: {programs}',
  help: `Aufruf: {command} [--program <Name>] [--key-from-clipboard]

Verbindet ein Programm auf diesem Computer mit Ihrem Konto bei Wolf-Agents.

  --program <Name>        Eines von: {programs}
                          Ohne diese Angabe wählen Sie aus einer Liste.
                          "other" zeigt den Eintrag und ändert keine Einstellungen.
  --key-from-clipboard    Übernimmt den API-Key, den Sie kopieren, während der Befehl
                          wartet: bis zu {longest} im eigenen Terminal, bis zu
                          {short}, wenn ein Assistent ihn startet.
                          Ohne diese Angabe fragt er nach dem Key und zeigt ihn nicht an.
  --help                  Zeigt diesen Text.

Er braucht eine stabile Version von Node.js 24.24.0 oder neuer aus der Reihe 24 oder ab 26.15.1 aus der Reihe 26. Claude Desktop unter Windows verbinden Sie von Hand.
Status 0: fertig, der Text sagt, was geschehen ist. 1: Vorher ist etwas zu tun, der
Text sagt, was. 2: Keine Einstellung wurde geändert, starten Sie den Befehl noch einmal.

Portal: ${portal}`,
  key_in_command: 'Schreiben Sie nie einen API-Key in einen Befehl. Dieser steht jetzt vielleicht im Verlauf Ihrer Befehle. Sperren Sie ihn im Portal unter „API-Keys“. Erstellen Sie einen neuen und ersetzen Sie den alten in allen Programmen, die ihn verwenden.',
  node: 'Hier läuft Node.js {version}. Sie brauchen eine stabile Version von Node.js 24 (ab 24.24.0) oder 26 (ab 26.15.1). Brauchen andere Projekte Ihre Version, behalten Sie sie und installieren Sie die passende mit nvm oder fnm daneben. Sonst bekommen Sie Node.js unter https://nodejs.org/en/download. Öffnen Sie ein neues Terminal, prüfen Sie mit node --version und versuchen Sie es erneut. Verwendet Ihr Assistent weiter die alte Version, wiederholen Sie die Einrichtung.',
  root: 'Starten Sie diesen Befehl mit Ihrem eigenen Benutzerkonto, ohne sudo. Er braucht keinen Administrator. Sonst könnte Ihr Programm seine eigenen Einstellungen nicht mehr ändern.',
  no_program: 'Nennen Sie das Programm, zum Beispiel --program claude-code. Programme: {programs}',
  no_terminal: 'Die verdeckte Eingabe braucht ein eigenes Terminal. Starten Sie den Befehl in Ihrem Terminal oder ergänzen Sie --key-from-clipboard.',
  no_clipboard: 'Hier gibt es keine Zwischenablage, die dieser Befehl lesen kann{tools}. Starten Sie stattdessen diesen Befehl in Ihrem eigenen Terminal und fügen Sie den API-Key dort ein:\n{command} --program {name}',
  no_key: 'In {time} wurde kein passender API-Key kopiert. Fehlt „wolfagents_“, erstellen Sie im Portal einen neuen. Starten Sie denselben Befehl noch einmal und kopieren Sie den ganzen Key, während er wartet.\nAuf einem anderen Computer, über SSH oder in einem Container sieht der Befehl Ihre Zwischenablage nicht. Starten Sie dann diesen Befehl in Ihrem eigenen Terminal und fügen Sie den Key dort ein:\n{command} --program {name}',
  no_other_key: 'In dieser Zeit wurde kein API-Key kopiert, den der Befehl eintragen konnte. Erstellen Sie im Portal einen neuen. Starten Sie dann denselben Befehl noch einmal und kopieren Sie den neuen, während er wartet.',
  permission_unknown: 'app.wolf-agents.com hat nicht gesagt, ob dieser API-Key Checks starten darf. Deshalb wurde er nicht eingetragen. Warten Sie eine Minute und starten Sie denselben Befehl noch einmal.',
  key_invalid: 'Dieser API-Key ist ungültig. Vielleicht ist er abgelaufen oder wurde gelöscht. Erstellen Sie im Portal einen neuen.',
  key_forbidden: 'Das Portal hat den Zugriff verweigert. Prüfen Sie, ob Ihr Konto aktiv und Ihre E-Mail-Adresse bestätigt ist. Erstellen Sie im Portal einen API-Key mit dem Recht, Checks zu starten.',
  desktop_windows: `Claude Desktop liest unter Windows je nach Installation eine andere Datei. Deshalb trägt der Befehl dort nichts ein. Verbinden Sie stattdessen Claude Code; der Eintrag gilt auch in Claude Desktop unter „Code“:\n{command} --program claude-code\nOder tragen Sie Wolf-Agents von Hand ein: ${byHand}`,
  still_running: '{program} läuft noch und würde den neuen Eintrag mit seinen älteren Einstellungen überschreiben. Beenden Sie es ganz und starten Sie denselben Befehl noch einmal.',
  too_slow: `Windows hat nicht rechtzeitig geantwortet. Deshalb hat der Befehl abgebrochen. Starten Sie denselben Befehl noch einmal oder tragen Sie Wolf-Agents von Hand ein: ${byHand}`,
  too_many: 'Gerade kommen zu viele Anfragen an. Warten Sie eine Minute und starten Sie denselben Befehl noch einmal.',
  proxy_address: 'http://proxy.example:8080',
  proxy: 'Ihr Netz verwendet einen Proxy, den Node.js nicht von selbst benutzt. Starten Sie den Befehl so:\n{withProxy}',
  certificate_file: '/pfad/zu/firma.pem',
  certificate: 'Ihr Netz ersetzt das Zertifikat von app.wolf-agents.com durch eines, dem Node.js nicht vertraut. Das ist in Firmen mit eigenen Zertifikaten üblich. Trifft das zu, starten Sie den Befehl so, dann vertraut Node.js allem, dem Ihr Computer vertraut:\n{withSystem}',
  certificate_missing: 'Ihr Netz ersetzt das Zertifikat von app.wolf-agents.com, und auch dieser Computer vertraut dem neuen nicht. Bitten Sie Ihre IT um das Firmenzertifikat als Datei und starten Sie den Befehl so:\n{withFile}',
  unreachable: 'Der API-Key ließ sich nicht prüfen, weil app.wolf-agents.com gerade nicht erreichbar ist. Versuchen Sie es später noch einmal. Läuft der Befehl in einer geschützten Umgebung eines Assistenten, erlauben Sie ihm den Zugriff auf das Netz.',
  tls: 'Die Prüfung der Zertifikate ist hier abgeschaltet (NODE_TLS_REJECT_UNAUTHORIZED). Schalten Sie sie zuerst wieder ein.',
  file_format: `Diese Datei kann der Befehl nicht sicher ändern: {file}\nPrüfen Sie, ob {program} sie selbst noch lesen kann. Auch ein ungewöhnlicher älterer Eintrag „wolf-agents“ kann der Grund sein. Oder tragen Sie Wolf-Agents von Hand ein: ${byHand}`,
  entry_tls: 'Der ältere Eintrag „wolf-agents“ schaltet die Prüfung der Zertifikate ab (NODE_TLS_REJECT_UNAUTHORIZED): {file}\nSo startet Wolf-Agents nicht. Löschen Sie diese Zeile aus dem Eintrag und starten Sie den Befehl noch einmal.',
  entry_foreign: `In dieser Datei gibt es schon einen Eintrag „wolf-agents“, der etwas anderes startet: {file}\nDer Befehl ändert ihn nicht. Klären Sie zuerst, wozu er gehört. Sie können Wolf-Agents auch von Hand unter einem anderen Namen eintragen: ${byHand}`,
  place_relative: '{variable} nennt keinen vollständigen Pfad. Welcher Ordner gemeint ist, hängt davon ab, wo {program} startet. Tragen Sie dort den vollständigen Pfad ein und starten Sie den Befehl noch einmal.',
  file_system: `Auf diesem Laufwerk lässt sich die Datei nicht sicher ändern: {file}\nNutzen Sie ein Laufwerk, das Ihre privaten Dateien schützt. Erst dann können Sie den Eintrag von Hand vornehmen: ${byHand}`,
  file_link: `{program} erreicht seine Einstellungen über eine Verknüpfung: {file}\nDas Ziel kann öffentlich oder freigegeben sein. Lassen Sie den Speicherort prüfen. Nutzen Sie die Anleitung zum Eintragen von Hand nur für eine private Datei: ${byHand}`,
  file_open: `Andere Personen könnten diese Datei lesen: {file}\nHalten Sie Datei und Ordner privat. Nur Sie, das System und Administratoren dürfen Zugriff haben. Erst wenn das geklärt ist, starten Sie denselben Befehl noch einmal oder folgen Sie dieser Anleitung: ${byHand}`,
  rights_unknown: `Windows konnte nicht feststellen, wer diese Datei lesen darf: {file}\nLassen Sie die Zugriffsrechte prüfen. Erst wenn Datei und Ordner privat sind, starten Sie denselben Befehl noch einmal oder folgen Sie dieser Anleitung: ${byHand}`,
  file_protected: 'Diese Datei ist schreibgeschützt: {file}\nPrüfen Sie, ob Sie die Datei ändern dürfen und ob sie privat ist. Erlauben Sie erst dann Änderungen und starten Sie denselben Befehl noch einmal. Fragen Sie im Zweifel Ihre IT.',
  file_busy: 'Diese Datei ändert sich ständig. Beenden Sie {program} und starten Sie den Befehl noch einmal: {file}',
  file_access: 'Hier darf der Befehl nicht schreiben: {file}\nStarten Sie denselben Befehl noch einmal in Ihrem eigenen Terminal mit Ihrem normalen Benutzerkonto. Lassen Sie bei Bedarf Ihre Schreibrechte prüfen.',
  failed: 'Die Einrichtung ließ sich nicht abschließen ({code}). Prüfen Sie, ob Speicherplatz frei ist und Sie Dateien speichern dürfen. Starten Sie dann denselben Befehl noch einmal. Falls Sie Hilfe brauchen, geben Sie nur den Fehlercode weiter.',
  cancelled: 'Abgebrochen.',
  resume: 'Zum Fortsetzen starten Sie denselben Befehl noch einmal.',
};

export const languages = { en: english, de: german };

/** Speaks the language of this system, English where there is no German. */
export function speaker(locale = Intl.DateTimeFormat().resolvedOptions().locale) {
  const texts = /^de\b/iu.test(locale) ? german : english;
  return (name, values = {}) => texts[name].replace(/\{(\w+)\}/gu, (_, value) => values[value] ?? '');
}
