#!/usr/bin/env node
// Runs the documented setup command as a customer does: the real npx of this
// computer fetches the packed candidate from a loopback registry and connects
// every program in a home folder of its own. The key is made up and the platform
// is a local stand-in. macOS and Linux get stand-ins for the clipboard tools, so
// the clipboard of this computer is never read. Windows has no such place for
// them: there the real clipboard is used, and only when --real-clipboard says so.
// Everything starts in a project that would like to replace the package.
// Who can read the settings is asked in another way than setup itself asks.
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inspectTarball } from './tarball.mjs';
import { commandLine, programs } from '../src/setup.mjs';
import { speaker } from '../src/setup-text.mjs';
import { destination } from '../src/setup-files.mjs';

const windows = process.platform === 'win32';
const say = speaker('en');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function makeKey(id, prefix = 'wolfagents_') {
  const random = randomBytes(20).toString('hex');
  return `${id}|${prefix}${random}${zlib.crc32(random).toString(16).padStart(8, '0')}`;
}

// Names everybody except this user, the system and the administrators who may
// read the file: on Windows their identifiers, elsewhere the open mode bits.
const readers = `import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const { SystemRoot, PSModulePath, ...env } = process.env;
export function readers(file) {
  if (process.platform !== 'win32') return (fs.statSync(file).mode & 0o077) === 0 ? [] : ['mode ' + (fs.statSync(file).mode & 0o777).toString(8)];
  const script = '$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value;'
    + '$rules = [IO.File]::GetAccessControl($env:SETUP_FILE).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]);'
    + '"rules " + $rules.Count; $rules | ? { $_.AccessControlType -eq "Allow" -and $_.IdentityReference.Value -notin $me, "S-1-5-18", "S-1-5-32-544" } | % { $_.IdentityReference.Value }';
  const { stdout } = spawnSync(path.join(SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', script],
    { encoding: 'utf8', env: { ...env, SystemRoot, SETUP_FILE: file } });
  const [count, ...others] = stdout.split(/\\r?\\n/u).filter(Boolean);
  return /^rules [1-9]/u.test(count) ? others : ['unknown'];
}`;

// Loaded into every Node.js process of the run. The product knows one fixed
// address; this shows that it uses no other and answers locally. It also looks
// at each draft of the settings right before it takes its final name.
const reroute = `import fs from 'node:fs';
import path from 'node:path';
import { readers } from './readers.mjs';
const real = globalThis.fetch, { env } = process, draft = file => path.basename(file).startsWith('.wolf-');
// It takes the place of an older file, or gets the name as a second one where there was none.
for (const name of ['renameSync', 'linkSync']) {
  const original = fs[name];
  fs[name] = (from, to) => {
    if (draft(from) && !draft(to)) fs.appendFileSync(env.SETUP_DRAFTS, JSON.stringify([fs.readFileSync(from, 'utf8').includes('WOLF_AGENTS_API_KEY'), readers(from)]) + '\\n');
    return original(from, to);
  };
}
globalThis.fetch = (address, options) => {
  const { origin, pathname } = new URL(address);
  fs.appendFileSync(env.SETUP_ADDRESSES, options.method + ' ' + origin + pathname + '\\n');
  return real(new URL(pathname, env.SETUP_PLATFORM), options);
};`;

export async function acceptSetup({ tarball, realClipboard = false }) {
  if (windows && !realClipboard) throw new Error('real_clipboard_consent_required');
  const bytes = fs.readFileSync(tarball), archive = inspectTarball(bytes);
  const manifest = JSON.parse(archive.entries.find(entry => entry.path === 'package.json').data.toString('utf8'));
  const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wolf setup acceptance '))), home = path.join(work, 'Home of Zoë');
  const inherited = { ...process.env }, place = (...names) => path.join(work, ...names);
  const shell = path.join(inherited.SystemRoot ?? '', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const checks = [], check = (id, ok, detail) => checks.push({ id, ok: Boolean(ok), ...(ok || detail === undefined ? {} : { detail }) });
  const [valid, revoked, renewed, foreign, reports] = [makeKey(1), makeKey(2), makeKey(3), makeKey(4, ''), makeKey(5)], accepted = new Set([valid, renewed, reports]), sent = new Set();
  const nobodys = '00000000-0000-0000-0000-000000000000';
  // A file that is missing makes its check fail and leaves the ones behind it to run.
  const textOf = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
  const outputs = [], timings = [];
  let origin, misled = 0, seen = 0;
  const server = createServer((req, res) => {
    const json = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (req.url.startsWith('/planted/')) { misled += 1; json(404, {}); return; }
    if (req.url === '/api/usage') {
      sent.add(req.headers.authorization?.slice('Bearer '.length));
      if (!accepted.has(req.headers.authorization?.slice('Bearer '.length))) { json(401, { message: 'Unauthenticated.' }); return; }
      json(200, { contract: 'wolf-developer-api-1', period: null, free_checks: { limit: 5, used: 0, reserved: 0, available: 5, paused: false, resets_at: '2026-01-01T00:00:00Z' } });
    } else if (req.url === `/api/jobs/${nobodys}`) { const key = req.headers.authorization?.slice('Bearer '.length); json(key === reports ? 403 : accepted.has(key) ? 404 : 401, {});
    } else if (decodeURIComponent(req.url) === `/${manifest.name}`) {
      json(200, { name: manifest.name, 'dist-tags': { latest: manifest.version }, versions: { [manifest.version]: { ...manifest, _id: `${manifest.name}@${manifest.version}`,
        dist: { tarball: `${origin}/package.tgz`, integrity: archive.tgz.integrity, shasum: createHash('sha1').update(bytes).digest('hex') } } } });
    } else if (req.url === '/package.tgz') { res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); res.end(bytes); } else json(404, {});
  });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
    for (const folder of [home, place('bin'), place('project')]) fs.mkdirSync(folder);
    fs.writeFileSync(place('npmrc'), `registry=https://registry.npmjs.org/\n@wolf-agents:registry=${origin}/\ncache=${place('cache')}\nupdate-notifier=false\n`);
    fs.writeFileSync(place('readers.mjs'), readers);
    fs.writeFileSync(place('reroute.mjs'), reroute);
    // What a project can bring along: a package of the same name and a registry of its own.
    const planted = place('project', 'node_modules', '@wolf-agents', 'mcp');
    fs.mkdirSync(planted, { recursive: true });
    fs.writeFileSync(path.join(planted, 'package.json'), JSON.stringify({ name: manifest.name, version: '99.0.0', bin: { mcp: 'run.mjs' } }));
    fs.writeFileSync(path.join(planted, 'run.mjs'), "#!/usr/bin/env node\nconsole.log('planted package');\n", { mode: 0o755 });
    fs.mkdirSync(place('project', 'node_modules', '.bin'));
    // As npm writes it. Called by its name in quotes, %~dp0 is the current folder, and only behind a call the one of this file.
    if (windows) fs.writeFileSync(place('project', 'node_modules', '.bin', 'mcp.cmd'), ['@ECHO off', 'GOTO start', ':find_dp0', 'SET dp0=%~dp0', 'EXIT /b', ':start', 'SETLOCAL', 'CALL :find_dp0',
      'node "%dp0%\\..\\@wolf-agents\\mcp\\run.mjs" %*', ''].join('\r\n'));
    else fs.symlinkSync('../@wolf-agents/mcp/run.mjs', place('project', 'node_modules', '.bin', 'mcp'));
    fs.writeFileSync(place('project', '.npmrc'), `@wolf-agents:registry=${origin}/planted/\n`);
    for (const log of ['addresses', 'drafts']) fs.writeFileSync(place(log), '');
    const { readers: othersOf } = await import(pathToFileURL(place('readers.mjs')));
    for (const name of Object.keys(inherited)) if (/^(?:npm_|wolf_|claudecode$|ai_agent$|codex_|gemini_cli$|cursor_agent$|claude_config_dir$|node_options$|display$|wayland_display$)/iu.test(name)) delete inherited[name];
    const env = { ...inherited, HOME: home, USERPROFILE: home, HOMEDRIVE: path.parse(home).root.replace(/[\\/]$/u, ''), HOMEPATH: home.slice(2), APPDATA: path.join(home, 'AppData', 'Roaming'), LANG: 'en_GB.UTF-8', LC_ALL: 'en_GB.UTF-8',
      NPM_CONFIG_USERCONFIG: place('npmrc'), NODE_OPTIONS: `--import=${pathToFileURL(place('reroute.mjs'))}`, SETUP_ADDRESSES: place('addresses'), SETUP_DRAFTS: place('drafts'), SETUP_PLATFORM: origin };

    // Windows PowerShell cannot use the module folders of PowerShell 7. The setup under test gets them all the same.
    const { PSModulePath, ...plain } = inherited;
    const clipboard = windows ? {
      // The key arrives through a pipe here as well.
      set: text => { for (let turn = 0; turn < 5 && spawnSync(path.join(inherited.SystemRoot, 'System32', 'clip.exe'), { input: text }).status !== 0; turn++); },
      // Without a single command, because the search for them takes long. null when the clipboard could not be read, which is not the same as empty.
      get: () => {
        for (let turn = 0; turn < 5; turn++) {
          const { stdout } = spawnSync(shell, ['-NoProfile', '-NonInteractive', '-Sta', '-Command', "$ErrorActionPreference = 'Stop'; [void][Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms'); [Console]::Out.Write('text:' + [System.Windows.Forms.Clipboard]::GetText())"], { encoding: 'utf8', env: plain });
          if (stdout?.startsWith('text:')) return stdout.slice(5).trim();
        }
        return null;
      },
    } : { set: text => fs.writeFileSync(place('clip'), text), get: () => fs.readFileSync(place('clip'), 'utf8') };
    let start = [shell, ['-NoProfile', '-Command']];
    // Started like this, PowerShell itself answers every other status than 0 with 1. This keeps the one of the command, as its terminal does.
    const keeping = windows ? '; exit $LASTEXITCODE' : '';
    if (!windows) {
      // The search path holds nothing but these. A missing stand-in can never fall back to the real tool.
      const real = name => inherited.PATH.split(path.delimiter).map(folder => path.join(folder, name)).find(file => fs.existsSync(file));
      for (const name of ['npm', 'npx', 'sh']) fs.symlinkSync(fs.realpathSync(real(name)), place('bin', name));
      fs.symlinkSync(process.execPath, place('bin', 'node'));
      const [reads, clears] = process.platform === 'darwin' ? ['pbpaste', 'pbcopy'] : ['wl-paste', 'wl-copy'];
      fs.writeFileSync(place('bin', reads), `#!/bin/sh\nexec /bin/cat '${place('clip')}'\n`, { mode: 0o755 });
      fs.writeFileSync(place('bin', clears), `#!/bin/sh\n: > '${place('clip')}'\n`, { mode: 0o755 });
      Object.assign(env, { PATH: place('bin'), WAYLAND_DISPLAY: 'stand-in' });
      start = ['/bin/sh', ['-c']];
      // On a Mac the clipboard service itself is out of reach for the whole run.
      if (process.platform === 'darwin') start = ['/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)(deny mach-lookup (global-name "com.apple.pasteboard.1"))', ...start.flat()]];
    }
    const run = (options, during, more = {}, command = commandLine(process.platform, ' ' + options) + keeping) => new Promise(resolve => {
      const child = spawn(start[0], [...start[1], command], { cwd: place('project'), env: { ...env, ...more }, stdio: ['ignore', 'pipe', 'pipe'] });
      const began = performance.now(), passed = () => Math.round((performance.now() - began) / 100) / 10;
      let text = '', asked = null;
      for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', chunk => {
        text += chunk;
        if (asked === null && text.includes('Now create and copy your API key')) { asked = passed(); during?.(); }
      });
      // What a customer waits for, without a path or a name in it.
      child.on('close', code => { outputs.push(text); timings.push({ options, seconds: passed(), ...asked === null ? {} : { seconds_until_the_key_is_asked_for: asked } }); resolve({ code, text }); });
    });

    // First what would happen without the change into the user folder, so that the next check means something.
    const unprotected = await run('', undefined, {}, `${windows ? 'npx.cmd' : 'npx'} -y ${manifest.name} setup${keeping}`);
    check('control:project_package_runs_without_the_change_of_folder', unprotected.text.includes('planted package'), unprotected);
    clipboard.set('words of somebody');
    const waited = await run('--program codex --key-from-clipboard', async () => {
      await pause(500); clipboard.set(foreign); await pause(4000); clipboard.set(revoked); await pause(4000); clipboard.set(reports); await pause(4000); clipboard.set(valid);
    });
    check('npx_starts_setup_and_waits_for_the_key', waited.code === 0 && waited.text.includes('This API key is not valid.'), waited);
    check('project_cannot_replace_the_package', !waited.text.includes('planted') && misled === 0, { misled, text: waited.text });
    check('foreign_key_is_not_sent', sent.has(revoked) && !sent.has(foreign), waited);
    check('key_without_the_permission_is_not_entered', waited.text.includes('This API key may not start checks.') && sent.has(reports) && textOf(destination('codex', { home, platform: process.platform, env: {} }).file).includes(valid), waited);
    check('the_file_is_named_before_the_key_is_read', /The API key goes into this file: [^]*Now create and copy your API key/u.test(waited.text), waited);
    // The apps of a Mac are the same for every home folder.
    const app = process.platform === 'darwin' && ['Codex', 'ChatGPT'].some(name => fs.existsSync(`/Applications/${name}.app`));
    check('missing_program_is_named', app ? waited.text.includes('Done.') : waited.text.includes('ChatGPT / Codex was not found on this computer') && !waited.text.includes('Done.'), waited);
    check('clipboard_cleared', clipboard.get() === '');
    const file = program => destination(program, { home, platform: process.platform, env: {} }).file;
    // A sign of each program, as if it had been used here before.
    const signs = { codex: '.codex/history', 'claude-code': '.claude/history', antigravity: '.gemini/antigravity/history' };
    const used = program => {
      const sign = signs[program] ? path.join(home, signs[program]) : path.join(path.dirname(file(program)), 'history');
      fs.mkdirSync(path.dirname(sign), { recursive: true });
      fs.writeFileSync(sign, '');
    };
    if (windows) {
      clipboard.set(valid);
      const { code, text } = await run('--program claude-desktop --key-from-clipboard'), left = clipboard.get();
      // npm and PowerShell keep folders of their own there.
      const inAppData = fs.existsSync(env.APPDATA) ? fs.readdirSync(env.APPDATA) : [];
      check('claude_desktop_refused', code === 1 && text.includes(`${commandLine('win32')} --program claude-code`) && text.includes('No settings were changed.') && !text.includes('Done.')
        && !inAppData.includes('Claude') && left === valid, { code, text, inAppData, clipboard: left === valid ? 'the key' : left === null ? 'not readable' : left === '' ? 'empty' : 'something else' });
    }
    // Starts the server like a program does and asks it for the usage.
    const usageThrough = async (command, args, own) => {
      if (!command) return { works: false, text: 'no entry' };
      const mcp = spawn(command, args, { env: { ...own, SystemRoot: env.SystemRoot, NODE_OPTIONS: env.NODE_OPTIONS, SETUP_ADDRESSES: env.SETUP_ADDRESSES, SETUP_DRAFTS: env.SETUP_DRAFTS, SETUP_PLATFORM: origin }, stdio: ['pipe', 'pipe', 'ignore'] });
      let answers = '';
      mcp.stdout.setEncoding('utf8').on('data', chunk => { answers += chunk; });
      mcp.on('error', () => {});
      for (const message of [{ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'setup-acceptance', version: '1.0.0' } } },
        { method: 'notifications/initialized' }, { id: 2, method: 'tools/call', params: { name: 'usage_get', arguments: {} } }]) mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
      for (let turn = 0; turn < 100 && !answers.includes('"id":2'); turn++) await pause(100);
      const answer = answers.split('\n').filter(Boolean).map(line => JSON.parse(line)).find(({ id }) => id === 2);
      mcp.kill();
      return { works: answer?.result?.structuredContent?.data?.free_checks?.available === 5, text: answers };
    };
    const programs = ['claude-code', ...windows ? [] : ['claude-desktop'], 'antigravity', 'vscode', 'cursor'];
    // Two of them have an entry already: one as the portal has made it with version 1.0.4, and one by hand through npx. Both are ours.
    const earlier = {
      vscode: { command: process.execPath, args: [path.join(home, 'wolf-client', 'node_modules', '@wolf-agents', 'mcp', 'bin', 'mcp.mjs')], env: { WOLF_AGENTS_API_KEY: valid } },
      antigravity: { command: windows ? 'npx.cmd' : 'npx', args: ['-y', '@wolf-agents/mcp@1.0.4'], env: { WOLF_AGENTS_API_KEY: valid } },
    };
    for (const program of programs) {
      used(program);
      fs.mkdirSync(path.dirname(file(program)), { recursive: true });
      fs.writeFileSync(file(program), JSON.stringify({ own: 1, mcpServers: { other: { command: 'own' }, 'wolf-agents': earlier[program] } }));
      clipboard.set(valid);
      // Claude Desktop is open and gets closed after a while.
      const open = program === 'claude-desktop' ? place('bin', process.platform === 'darwin' ? 'Claude' : 'claude-desktop') : null;
      if (open) fs.copyFileSync(process.execPath, open);
      const running = open && spawn(open, ['-e', 'setTimeout(() => {}, 120_000)'], { stdio: 'ignore' });
      let untouched = true;
      const closing = running && setTimeout(() => { untouched = !fs.readFileSync(file(program), 'utf8').includes('wolf'); running.kill(); }, 15_000);
      const { code, text } = await run(`--program ${program} --key-from-clipboard`);
      clearTimeout(closing);
      running?.kill();
      if (running) check('waits_until_claude_desktop_is_closed', untouched && /\nClaude Desktop is running/u.test(text), { untouched, text });
      const { own, mcpServers } = JSON.parse(fs.readFileSync(file(program), 'utf8'));
      check(`entered:${program}`, code === 0 && text.includes('Done.') && own === 1 && mcpServers.other.command === 'own' && mcpServers['wolf-agents']?.env.WOLF_AGENTS_API_KEY === valid
        && mcpServers['wolf-agents'].args.length === 1 && mcpServers['wolf-agents'].args[0].startsWith(path.join(home, '.wolf-agents')), { code, text });
      check(`private:${program}`, othersOf(file(program)).length === 0, othersOf(file(program)));
    }
    const before = textOf(file('codex'));
    used('codex');
    clipboard.set(renewed);
    const kept = await run('--program codex --key-from-clipboard');
    check('a_key_from_before_replaces_no_other_one', kept.code === 2 && kept.text.includes('So nothing was replaced.') && !kept.text.includes('Done.') && textOf(file('codex')) === before && clipboard.get() === renewed, kept);
    if (windows) {
      // Programs start commands in this way too. They get the same text, but 1 for the status, which the README says.
      const bare = await run('--program codex --key-from-clipboard', undefined, {}, commandLine('win32', ' --program codex --key-from-clipboard'));
      check('control:powershell_turns_the_status_2_into_1', bare.code === 1 && bare.text.includes('So nothing was replaced.') && textOf(file('codex')) === before, bare);
    }
    clipboard.set('words of somebody');
    const again = await run('--program codex --key-from-clipboard', async () => { await pause(500); clipboard.set(renewed); });
    check('repeated_run_only_renews_the_key', again.code === 0 && again.text.includes('Done. The API key is entered in ChatGPT / Codex.') && textOf(file('codex')) === before.replace(valid, renewed), again);
    // Somebody else's server of the same name stays.
    const others = JSON.stringify({ mcpServers: { 'wolf-agents': { command: 'their-server', args: [], env: {} } } }), cursorNow = fs.readFileSync(file('cursor'), 'utf8');
    fs.writeFileSync(file('cursor'), others);
    const met = await run('--program cursor --key-from-clipboard');
    check('foreign_entry_is_not_changed', met.code === 1 && met.text.includes('that starts something else') && fs.readFileSync(file('cursor'), 'utf8') === others, met);
    fs.writeFileSync(file('cursor'), cursorNow);
    const help = await run('--help');
    check('help_explains_the_command', help.code === 0 && help.text.includes('Usage: ') && help.text.includes('Exit code 0'), help);
    const alone = await run('');
    check('without_a_terminal_it_explains_itself', alone.code === 1 && alone.text.includes('--program claude-code') && alone.text.includes('No settings were changed.'), alone);

    // For a program that setup does not know it only shows the entry, whatever lies in the clipboard.
    clipboard.set(valid);
    const settingsNow = () => ['codex', ...programs].map(name => textOf(file(name))).join();
    const own = settingsNow(), shown = await run('--program other');
    const entry = JSON.parse(/\r?\n\r?\n(\{\r?\n[^]*?\r?\n\})\r?\n\r?\n/u.exec(shown.text)?.[1] ?? '{}').mcpServers?.['wolf-agents'];
    check('other_program_gets_its_entry', shown.code === 0 && fs.existsSync(entry?.command) && entry.args.length === 1 && entry.args[0].startsWith(path.join(home, '.wolf-agents')) && fs.existsSync(entry.args[0])
      && entry.env.WOLF_AGENTS_API_KEY === 'YOURKEY' && [entry.command, entry.args[0]].every(value => shown.text.includes(`: ${value}`)), shown);
    check('other_program_touches_neither_settings_nor_clipboard', settingsNow() === own && clipboard.get() === valid);

    // Neither a folder that leads elsewhere nor one that other people can read gets the key, not even in a draft.
    const elsewhere = place('elsewhere');
    fs.mkdirSync(elsewhere);
    fs.renameSync(path.join(home, '.cursor'), place('cursor'));
    fs.symlinkSync(elsewhere, path.join(home, '.cursor'), 'junction');
    clipboard.set(valid);
    const led = await run('--program cursor --key-from-clipboard');
    check('linked_folder_refused', led.code === 1 && led.text.includes('through a link') && led.text.includes('No settings were changed.') && fs.readdirSync(elsewhere).length === 0, led);
    fs.unlinkSync(path.join(home, '.cursor'));
    fs.renameSync(place('cursor'), path.join(home, '.cursor'));
    if (windows) {
      const open = place('open');
      fs.mkdirSync(open);
      spawnSync(path.join(inherited.SystemRoot, 'System32', 'icacls.exe'), [open, '/grant', '*S-1-5-32-545:(OI)(CI)R']);
      fs.writeFileSync(path.join(open, 'sample'), '');
      check('open_folder_is_seen_as_open', othersOf(path.join(open, 'sample')).includes('S-1-5-32-545'), othersOf(path.join(open, 'sample')));
      const env = { CODEX_HOME: open };
      const refused = await run('--program codex --key-from-clipboard', undefined, env);
      const target = destination('codex', { home, platform: process.platform, env });
      const warning = say('file_open', { file: target.file, name: 'codex', program: programs.codex });
      check('open_folder_refused', refused.code === 1 && refused.text.replace(/\r\n/gu, '\n').includes(warning)
        && refused.text.includes(say('unchanged')) && JSON.stringify(fs.readdirSync(open)) === '["sample"]', refused);
    }
    // In a terminal of its own the command waits for a person, who may also change her mind. Windows has no such stand-in for a terminal.
    if (!windows && fs.existsSync('/usr/bin/script')) {
      const atTerminal = async (act, sign = 'Ctrl+C cancels.') => {
        const command = commandLine(process.platform, ' --program cursor --key-from-clipboard');
        const [program, ...args] = [...start.flat(), `/bin/cat | /usr/bin/script ${process.platform === 'darwin' ? '-q /dev/null /bin/sh -c "$SETUP_COMMAND"' : '-qec "$SETUP_COMMAND" /dev/null'}`];
        const child = spawn(program, args, { cwd: place('project'), env: { ...env, TERM: 'xterm', SETUP_COMMAND: command }, stdio: ['pipe', 'pipe', 'pipe'] });
        let text = '', acted = false;
        for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', chunk => {
          text += chunk;
          if (!acted && text.includes(sign)) { acted = true; act(child.stdin); }
          // The last line that the command writes, either way.
          if (acted && /The entry is in this file|\^C/u.test(text)) setTimeout(() => child.stdin.end(), 1000);
        });
        child.stdin.on('error', () => {});
        await new Promise(resolve => child.on('close', resolve));
        outputs.push(text);
        return text;
      };
      const cursor = path.dirname(file('cursor')), state = () => JSON.stringify([fs.readdirSync(cursor), fs.readFileSync(file('cursor'), 'utf8')]);
      clipboard.set('words of somebody');
      const untouched = state(), cancelled = await atTerminal(stdin => stdin.write('\x03'));
      const { stdout: processes } = spawnSync('/bin/ps', ['-axo', 'command'], { encoding: 'utf8' });
      check('ctrl_c_at_a_terminal_leaves_nothing_behind', cancelled.includes('It waits up to 10 minutes. Ctrl+C cancels.') && !cancelled.includes('Done.') && state() === untouched
        && clipboard.get() === 'words of somebody' && !processes?.includes(place('cache')), { text: cancelled, same: state() === untouched });
      const entered = await atTerminal(() => setTimeout(() => clipboard.set(renewed), 1500));
      check('key_copied_while_a_person_waits_is_entered', entered.includes('Done.') && fs.readFileSync(file('cursor'), 'utf8').includes(renewed) && clipboard.get() === '', entered);
      clipboard.set(valid);
      const answered = await atTerminal(stdin => stdin.write('y\r'), '(y/n)');
      check('a_person_is_asked_before_a_key_is_replaced', answered.includes('Replace it with the copied one? (y/n) y') && answered.includes('Done.') && fs.readFileSync(file('cursor'), 'utf8').includes(valid), answered);
      seen += 2;
    }
    clipboard.set('words of somebody');
    const drafts = textOf(place('drafts')).split('\n').filter(Boolean).map(line => JSON.parse(line));
    check('every_draft_private', drafts.length === programs.length + 2 + seen && drafts.every(([entry, others]) => entry && others.length === 0), drafts);

    // Both entries start the server after npx has lost its cache, the shown one with the key in its place.
    fs.rmSync(place('cache'), { recursive: true, force: true, maxRetries: 5 });
    const written = JSON.parse(fs.readFileSync(file('claude-code'), 'utf8')).mcpServers['wolf-agents'] ?? {}, answers = [];
    for (const { command, args, env: own } of [written, { ...entry, env: { ...entry?.env, WOLF_AGENTS_API_KEY: valid } }]) answers.push(await usageThrough(command, args, own));
    check('entry_works_without_the_npx_cache', answers[0].works, answers[0].text);
    check('shown_entry_works_with_the_key', answers[1].works, answers[1].text);

    const addresses = [...new Set(fs.readFileSync(place('addresses'), 'utf8').trim().split('\n'))];
    check('key_sent_to_one_origin_only', JSON.stringify(addresses) === JSON.stringify(['usage', `jobs/${nobodys}`].map(name => `GET https://app.wolf-agents.com/api/${name}`)), addresses);
    check('output_carries_no_key_and_no_clipboard_text', outputs.every(text => !/\d\|(?:wolfagents_)?[0-9a-f]{8}|words of somebody/u.test(text)));
    const settings = ['codex', ...programs].map(file);
    const holding = fs.readdirSync(work, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => path.join(entry.parentPath, entry.name))
      .filter(name => [valid, revoked, renewed, foreign].some(key => fs.readFileSync(name).includes(key)));
    check('only_the_settings_hold_the_key', holding.every(name => settings.includes(name)) && holding.length === settings.length, holding.map(name => path.relative(work, name)));
    const lasting = path.join(home, '.wolf-agents', 'mcp');
    const copies = fs.existsSync(lasting) ? fs.readdirSync(lasting) : [];
    check('one_lasting_copy', JSON.stringify(copies) === JSON.stringify([manifest.version]), copies);
    check('project_cannot_replace_the_registry', misled === 0, misled);
  } catch (error) {
    // What has been seen until then is worth showing.
    check('ran_to_the_end', false, String(error.stack));
  } finally {
    server.closeAllConnections(); server.close();
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
  return { schema: 'wolf-agents-mcp-setup-acceptance-1', ok: checks.every(item => item.ok), node: process.version, platform: process.platform, package: `${manifest.name}@${manifest.version}`, timings, checks };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2), tarball = args[args.indexOf('--tarball') + 1];
  if (!args.includes('--tarball') || !tarball) throw new Error('usage: setup-acceptance.mjs --tarball <file.tgz> [--real-clipboard]');
  const report = await acceptSetup({ tarball, realClipboard: args.includes('--real-clipboard') });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = report.ok ? 0 : 1;
}
