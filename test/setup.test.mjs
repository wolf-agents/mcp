// Everything here runs with a made-up key, a home folder of its own and tools
// that stand in for the clipboard. The clipboard of this computer is never touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { account, commandLine, keyIn, networkSettings, programs, setup, waitingTime } from '../src/setup.mjs';
import { openClipboard, run, windowsScript } from '../src/clipboard.mjs';
import { plan } from '../src/setup-format.mjs';
import { present, running } from '../src/setup-program.mjs';
import { SetupError, checkSettings, destination, install, lastingNode, othersCanRead, saveSettings, settingsRights } from '../src/setup-files.mjs';
import { languages, speaker } from '../src/setup-text.mjs';

const windows = process.platform === 'win32';
const root = fileURLToPath(new URL('..', import.meta.url)), version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version;
const token = (id, letter) => `${id}|wolfagents_${letter.repeat(40)}${zlib.crc32(letter.repeat(40)).toString(16).padStart(8, '0')}`;
const key = token(1, 'a'), renewed = token(2, 'b');
const server = '/own path/node_modules/@wolf-agents/mcp/bin/mcp.mjs', launch = { node: '/own path/node', server, origin: 'https://app.wolf-agents.com' };
const checks = ['usage_get', 'scan_start', 'scan_status'];
const change = (...settings) => plan(...settings).next, restriction = (...settings) => plan(...settings).restricted;

function workspace(t) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wolf setup-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  return home;
}
function write(file, text) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
function everyFile(folder) {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(entry => !entry.isDirectory()).map(entry => path.join(entry.parentPath, entry.name));
}

test('a key counts only when it is complete and stands alone', () => {
  assert.equal(keyIn(key), key);
  assert.equal(keyIn(`  ${key}\r\n`), key);
  for (const other of ['', key.slice(0, -1), key + 'a', key.replace('a', 'b'), `API-Key: ${key}`, `${key}\n${renewed}`, '1|' + 'a'.repeat(48), 'x'.repeat(70_000), key.toUpperCase()])
    assert.equal(keyIn(other), null, other.slice(0, 60));
  // The form that every Laravel application gives its keys, and one with a name of its own.
  for (const name of ['', 'other_']) assert.equal(keyIn(key.replace('wolfagents_', name)), null);
});

test('the first steps in each README connect the program before asking it for the allowance', () => {
  for (const file of ['README.md', 'README.de.md']) {
    const start = fs.readFileSync(path.join(root, file), 'utf8').split(/^## /mu)[1];
    const setup = start.indexOf(file === 'README.md' ? '(#quick-setup)' : '(#schnelle-einrichtung)');
    assert.ok(setup >= 0 && start.indexOf('usage_get') > setup, file);
    assert.match(start, /never (?:paste|put|send)[^.]*chat|nie in den Chat/iu);
    assert.match(start, /does not count as a check|zählt nicht als Check/iu);
    const commands = fs.readFileSync(path.join(root, file), 'utf8').split(/^## /mu)[2];
    for (const platform of ['darwin', 'win32']) {
      assert.ok(commands.includes(commandLine(platform, ' --key-from-clipboard')), file + ' choice');
      assert.ok(commands.includes(commandLine(platform, ' --program other')), file + ' manual');
      assert.ok(!commands.includes('--program other --key-from-clipboard'));
    }
  }
});
test('before setup can run, both quick guides explain a network failure loading the package', () => {
  for (const file of ['README.md', 'README.de.md']) {
    const section = fs.readFileSync(path.join(root, file), 'utf8').split(/^## /mu)[2];
    assert.match(section, /ENOTFOUND/u);
    assert.match(section, /ETIMEDOUT/u);
    assert.match(section, /Internetverbindung|internet connection/iu);
    assert.match(section, /noch einmal|same command again/iu);
  }
});

test('instructions to disable a key name the action in the portal and warn about other programs', () => {
  for (const [locale, file, revoke] of [['de', 'README.de.md', /sperren/iu], ['en', 'README.md', /revoke/iu]]) {
    const text = fs.readFileSync(path.join(root, file), 'utf8').split('### Claude Desktop')[0].trim().split('\n\n').at(-1);
    for (const hint of [text, languages[locale].changed, languages[locale].key_in_command]) {
      assert.match(hint, revoke);
      assert.match(hint, /API-Keys|API keys/u);
    }
    assert.match(text, /andere Programme|other programs/iu);
  }
});

test('Windows readers are warned before putting a key into a possible Store profile', () => {
  for (const file of ['README.md', 'README.de.md']) {
    const section = fs.readFileSync(path.join(root, file), 'utf8').split('### Claude Desktop')[1].split('**macOS')[0].replace(/\s+/gu, ' ');
    assert.match(section, /Store/u);
    assert.match(section, /most recently changed|zuletzt geändert/u);
    assert.match(section, /do not enter a key|keinen Key ein/iu);
  }
});

test('each program has its documented file on every system, and its own variable wins', () => {
  const at = (program, home, platform, env = {}) => destination(program, { home, platform, env }).file;
  for (const [program, name] of Object.entries({ codex: '.codex/config.toml', cursor: '.cursor/mcp.json', 'claude-code': '.claude.json',
    antigravity: '.gemini/config/mcp_config.json', vscode: '.copilot/mcp-config.json' })) {
    for (const platform of ['darwin', 'linux']) assert.equal(at(program, '/u', platform), '/u/' + name);
    assert.equal(at(program, 'D:\\User', 'win32'), path.win32.join('D:\\User', name));
  }
  assert.equal(at('claude-desktop', '/u', 'darwin'), '/u/Library/Application Support/Claude/claude_desktop_config.json');
  assert.equal(at('claude-desktop', '/u', 'linux'), '/u/.config/Claude/claude_desktop_config.json');
  const own = { CODEX_HOME: '/own/codex', CLAUDE_CONFIG_DIR: '/own/claude', COPILOT_HOME: '/own/copilot' };
  assert.equal(at('codex', '/u', 'linux', own), '/own/codex/config.toml');
  assert.equal(at('claude-code', '/u', 'darwin', own), '/own/claude/.claude.json');
  assert.equal(at('vscode', '/u', 'linux', own), '/own/copilot/mcp-config.json');
  assert.equal(at('cursor', '/u', 'linux', own), '/u/.cursor/mcp.json');
  // Which folder a partial path means depends on where the program starts. The usual file may belong to another account.
  for (const [program, name] of [['codex', 'CODEX_HOME'], ['claude-code', 'CLAUDE_CONFIG_DIR'], ['vscode', 'COPILOT_HOME']]) for (const platform of ['darwin', 'linux', 'win32'])
    for (const partial of ['second', './second', '~/second', ' ']) assert.throws(() => at(program, '/u', platform, { [name]: partial }), { reason: 'place_relative', values: { variable: name } });
  assert.equal(at('codex', '/u', 'linux', { CODEX_HOME: '', CLAUDE_CONFIG_DIR: 'second' }), '/u/.codex/config.toml');
});

test('JSON gains only wolf-agents and keeps permissions, numbers and indentation. Projects of Claude Code with a wolf-agents of their own are only counted', () => {
  const entry = secret => ({ command: launch.node, args: [launch.server], env: { WOLF_AGENTS_API_ORIGIN: launch.origin, WOLF_AGENTS_API_KEY: secret } });
  const extra = { 'claude-code': { type: 'stdio' }, cursor: { type: 'stdio' }, 'claude-desktop': {}, vscode: { type: 'stdio', tools: checks }, antigravity: { enabledTools: checks } };
  for (const [program, more] of Object.entries(extra)) {
    assert.deepEqual(JSON.parse(change('', program, key, launch)), { mcpServers: { 'wolf-agents': { ...more, ...entry(key) } } });
    const wolf = { type: 'local', command: 'npx', args: ['-y', '@wolf-agents/mcp@1.0.4'], env: { custom: 'keep', WOLF_AGENTS_API_KEY: 'old' }, tools: ['usage_get'], disabled: false };
    const old = { own: true, mcpServers: { other: { url: 'https://own.example' }, 'wolf-agents': wolf }, projects: { '/with': { own: 1, mcpServers: { 'wolf-agents': wolf } }, '/without': { mcpServers: { other: {} } } } };
    const next = { ...wolf, ...entry(renewed), env: { custom: 'keep', ...entry(renewed).env } };
    const expected = structuredClone(old);
    expected.mcpServers['wolf-agents'] = next;
    assert.deepEqual(JSON.parse(change(JSON.stringify(old), program, renewed, launch)), expected);
    assert.equal(plan(JSON.stringify(old), program, renewed, launch).projects, program === 'claude-code' ? 1 : 0);
  }
  const odd = { '/a': null, '/b': { mcpServers: null }, '/c': { mcpServers: 'wolf-agents' }, '/d': { mcpServers: { 'wolf-agents': null } } };
  assert.equal(plan(JSON.stringify({ projects: odd }), 'claude-code', key, launch).projects, 1);
  assert.match(change('{\n\t"id": 12345678901234567890, "small": 1.0\n}', 'cursor', key, launch), /^\{\n\t"id": 12345678901234567890,\n\t"small": 1\.0,\n\t"mcpServers"/u);
});

test('Codex keeps every other byte, whatever else its file contains', () => {
  const others = ['model = "own" # [mcp_servers.wolf-agents]', 'notify = ["a", # one', '  "b",', ']', 'instructions = """', '[mcp_servers.wolf-agents]', 'command = "not mine" ""',
    '"""', "literal = '''", '[mcp_servers.wolf-agents]', "''it''s'''", 'since = 2026-12-24T18:00:00Z', 'day = 2026-12-24 18:00:00.5+01:00', 'size = 1_000', 'ratio = -1.5e3',
    'mask = 0xFF', 'limit = inf', 'features.web = { on = true, "quoted key" = [1, 2] }', '', '[projects."C:\\\\Work"]', 'trust_level = "trusted"', '',
    '[[skills.config]]', 'name = "a"', '[[skills.config]]', 'name = "b"', '', '[mcp_servers.other]', 'command = "other"', 'args = []', '[mcp_servers.other.env]', 'WOLF_AGENTS_API_KEY = "not mine"'];
  for (const end of ['\n', '\r\n']) {
    const old = others.join(end);
    const first = change(old, 'codex', key, launch);
    assert.ok(first.startsWith(old + end + end + '[mcp_servers.wolf-agents]' + end));
    assert.equal(first.slice(old.length).split(end).filter(Boolean).length, 5);
    assert.ok(first.includes('enabled_tools = ' + JSON.stringify(checks)));
    assert.equal(change(first, 'codex', renewed, launch), first.replace(key, renewed));
  }
  const split = '[mcp_servers."wolf-agents"]\ncommand = \'npx\' # command = "untouched"\nargs = [\n "@wolf-agents/mcp", # why\n]\nenabled_tools = ["usage_get"]\n\n[mcp_servers.wolf-agents.env]\nWOLF_AGENTS_API_KEY = "old"\nWOLF_AGENTS_API_ORIGIN = "old"\ncustom = "a"';
  assert.equal(change(split, 'codex', renewed, launch), split.replace("'npx'", '"/own path/node"').replace('[\n "@wolf-agents/mcp", # why\n]', `["${server}"]`)
    .replace('KEY = "old"', `KEY = "${renewed}"`).replace('ORIGIN = "old"', 'ORIGIN = "https://app.wolf-agents.com"'));
  assert.ok(change('[mcp_servers]\nother = { command = "x" }\n', 'codex', key, launch).endsWith('\n'));
});

test('Codex refuses broken settings before asking for a key', { skip: windows }, async t => {
  const broken = [
    'model = "a"\n"model" = "b"', 'model = "a"\n[model]', '[features]\n[features]',
    'tools.one = true\ntools.one = false', 'features = { web = 1, web = 2 }',
    'limit = 2x', 'budget = 1__2', 'path = "C:\\Users\\Me"',
    '[mcp_servers.wolf-agents]\ncommand = "npx"\nargs = [1, "@wolf-agents/mcp"]\nenv = { WOLF_AGENTS_API_ORIGIN = "a", WOLF_AGENTS_API_KEY = "b" }',
  ];
  for (const [index, before] of broken.entries()) {
    const locale = index % 2 ? 'de' : 'en', pc = computer(t), file = path.join(pc.home, '.codex/config.toml');
    write(file, before);
    fs.writeFileSync(pc.clip, key);
    const { status, shown } = await pc.run(['--program', 'codex', '--key-from-clipboard'], { locale });
    assert.equal(status, 1, before);
    assert.ok(shown.includes(languages[locale].file_format.split('{')[0]) && shown.includes(languages[locale].unchanged));
    assert.doesNotMatch(shown, /wolfagents_|WOLF_AGENTS_API/u);
    assert.deepEqual([pc.started(), pc.requests, fs.readFileSync(file, 'utf8')], ['', [], before]);
  }
});

test('Codex still accepts repeated array tables and a # in the actual path', () => {
  const old = '[projects.one]\nactive = true\n[projects]\nroot = "."\n[[skills.config]]\nname = "a"\n[skills.config.options]\nx = 1\n'
    + '[[skills.config]]\nname = "b"\n[skills.config.options]\nx = 2\nweights = [{ v = 1 }, { v = 2 }]\n';
  const pathWithMark = { ...launch, server: server.replace('/own path/', '/Zoë #1/') };
  const text = change(old, 'codex', key, pathWithMark);
  assert.ok(text.startsWith(old));
  assert.equal(change(text, 'codex', renewed, pathWithMark), text.replace(key, renewed));
});

test('the invisible mark that some editors put in front stays where it is', async t => {
  const home = workspace(t), mark = '\uFEFF';
  for (const [program, text] of [['codex', 'model = "own"\r\n'], ['codex', ''], ['cursor', '{"own":1}']]) {
    const file = path.join(home, 'settings');
    fs.writeFileSync(file, mark + text);
    for (const secret of [key, renewed]) {
      await saveSettings({ base: home, file }, program, secret, launch);
      const now = fs.readFileSync(file, 'utf8');
      assert.equal(now, mark + change(text, program, secret, launch));
      assert.ok(now.includes(secret) && !now.slice(1).includes(mark));
    }
  }
});

test('a form that cannot be read with certainty is refused', () => {
  for (const [program, bad] of Object.entries({
    cursor: ['[]', '{"broken":', '{ // remark\n}', '{"mcpServers":[]}', '{"a":1,"\\u0061":2}'],
    'claude-code': ['{"projects":[]}'],
    codex: ['mcp_servers = {}', 'mcp_servers.wolf-agents.command = "x"', '[mcp_servers]\nwolf-agents = { command = "x" }', '[mcp_servers]\nwolf-agents.command = "x"', '[[mcp_servers]]',
      '[mcp_servers.wolf-agents]\ncommand = "npx"\nargs = ["@wolf-agents/mcp"]', '[mcp_servers.wolf-agents.env]\nA = "b"', '[mcp_servers.wolf-agents]\n[mcp_servers.wolf-agents]', 'bad = ', '[broken', 'open = "unfinished', 'open = """unfinished', 'a = 1 b = 2', 'a = [1, 2'],
  })) for (const text of bad) assert.throws(() => change(text, program, key, launch), undefined, text);
});

test('entries whose name only resembles ours stay as they are, and ours gets one of its own', () => {
  const names = ['wolf', 'wolf-agents-second', 'Wolf-Agents'], theirs = { command: 'npx', args: ['-y', '@wolf-agents/mcp@1.0.4'], env: { WOLF_AGENTS_API_KEY: 'old' } };
  const mcpServers = Object.fromEntries(names.map(name => [name, theirs]));
  const json = plan(JSON.stringify({ mcpServers, projects: { '/a': { mcpServers } } }), 'claude-code', key, launch), after = JSON.parse(json.next).mcpServers;
  assert.deepEqual([Object.keys(after), json.held, json.projects], [[...names, 'wolf-agents'], undefined, 0]);
  for (const name of names) assert.deepEqual(after[name], theirs);
  const toml = names.map(name => `[mcp_servers.${name}]\ncommand = "npx"\nargs = ["-y", "@wolf-agents/mcp@1.0.4"]\nenv = { WOLF_AGENTS_API_KEY = "old" }\n`).join('\n');
  const table = plan(toml, 'codex', key, launch);
  assert.ok(table.next.startsWith(`${toml}\n[mcp_servers.wolf-agents]\n`) && table.held === undefined);
});

test('an entry "wolf-agents" that does not start this package is recognized', () => {
  const json = entry => JSON.stringify({ mcpServers: { 'wolf-agents': entry } });
  const toml = ([command, ...args]) => `[mcp_servers.wolf-agents]\ncommand = ${JSON.stringify(command)}\nargs = ${JSON.stringify(args)}\nenv = { WOLF_AGENTS_API_ORIGIN = "a", WOLF_AGENTS_API_KEY = "b" }\n`;
  const ours = [['npx', '-y', '@wolf-agents/mcp'], ['npx.cmd', '--yes', '@wolf-agents/mcp@latest'], ['cmd', '/c', 'npx', '-y', '@wolf-agents/mcp@1.0.4'], ['/opt/homebrew/bin/node', server], ['wolf-agents-mcp'],
    ['npx', '-y', '@wolf-agents/mcp@1.0.4'], ['npx', '@wolf-agents/mcp@1.0.4'], ['npx.cmd', '-y', '@wolf-agents/mcp@1.0.4'], ['C:\\Program Files\\nodejs\\npx.cmd', '-y', '@wolf-agents/mcp@1.0.4'],
    // What the portal has entered on Windows with version 1.0.4, also with a space and an umlaut in the folder of the user, in both ways to write it.
    ...['Zoë', 'Zoë Müller', 'Zoe\u0308 Mu\u0308ller'].map(user => ['C:\\Program Files\\nodejs\\node.exe', `C:\\Users\\${user}\\wolf-client\\node_modules\\@wolf-agents\\mcp\\bin\\mcp.mjs`])];
  // Somebody else's program, one that only mentions ours, one around ours, and one with a similar name.
  const theirs = [['their-server', '--own'], ['node', '/x/wolf.mjs'], ['npx', '-y', 'their-server', '@wolf-agents/mcp'], ['op', 'run', '--', 'npx', '-y', '@wolf-agents/mcp'], ['their-wrapper', server], ['npx', '-y', '@wolf-agents/mcp-extra'],
    ['node', '/x/@wolf-agents/mcp/../other/run.mjs'], ['npx']];
  for (const program of ['claude-code', 'claude-desktop', 'antigravity', 'vscode', 'cursor', 'codex']) {
    const text = ([command, ...args]) => program === 'codex' ? toml([command, ...args]) : json({ command, args, env: { WOLF_AGENTS_API_KEY: 'b' } });
    for (const start of ours) assert.equal(plan(text(start), program, key, launch).held, 'b', start.join(' '));
    for (const start of theirs) assert.throws(() => plan(text(start), program, key, launch), { foreign: true }, start.join(' '));
  }
  for (const entry of [{ url: 'https://own.example' }, { type: 'http' }, { type: 'sse', url: 'x' }, { command: null }, { args: ['x'] }]) assert.throws(() => plan(json(entry), 'cursor', key, launch), { foreign: true });
  assert.throws(() => plan('[mcp_servers.wolf-agents]\nurl = "https://own.example"\n', 'codex', key, launch), { foreign: true });
  // An entry that starts nothing at all is nobody's.
  assert.equal(plan(json({ disabled: false }), 'cursor', key, launch).held, undefined);
});

test('an entry "wolf-agents" that does not start this package is never changed', { skip: windows }, async t => {
  for (const locale of ['en', 'de']) {
    const pc = computer(t), file = path.join(pc.home, '.cursor/mcp.json'), text = JSON.stringify({ mcpServers: { 'wolf-agents': { command: 'their-server', args: [], env: { TOKEN: 'foreign-secret' } } } });
    write(file, text);
    fs.writeFileSync(pc.clip, key);
    const { status, shown } = await pc.run(paste, { locale });
    assert.deepEqual([status, fs.readFileSync(file, 'utf8'), pc.requests, fs.readFileSync(pc.clip, 'utf8')], [1, text, [], key]);
    assert.ok(shown.includes(file) && shown.includes(languages[locale].unchanged) && !/their-server|foreign-secret|delete|löschen/u.test(shown), shown);
  }
});

test('a remote wolf-agents, a wrapper or an ambiguous start is left alone in every program', () => {
  for (const program of ['claude-code', 'claude-desktop', 'antigravity', 'vscode', 'cursor']) {
    for (const entry of [
      { serverUrl: 'https://other.example.test/mcp' }, { httpUrl: 'https://other.example.test/mcp' }, { sseUrl: 'other' },
      { command: 'npx', args: ['@wolf-agents/mcp'], serverUrl: 'other' },
      { env: { OTHER_SERVICE: 'own' } }, { headers: { Authorization: 'own' } },
      { command: 'npx', args: [null, '@wolf-agents/mcp'] }, { command: 'node-wrapper', args: [server] },
      { command: "another'node", args: [server] },
      { command: 'npx', args: ['other/@wolf-agents/mcp'] }, { command: 'cmd.exe', args: ['/c', server] },
    ]) assert.throws(() => plan(JSON.stringify({ mcpServers: { 'wolf-agents': entry } }), program, key, launch), { foreign: true }, program);
  }
  const codex = `[mcp_servers.wolf-agents]\ncommand = "node-wrapper"\nargs = ["${server}"]\nenv = { WOLF_AGENTS_API_ORIGIN = "a", WOLF_AGENTS_API_KEY = "b" }\n`;
  assert.throws(() => plan(codex, 'codex', key, launch), { foreign: true });
});

test('a remote wolf-agents added while setup waits is still left alone', { skip: windows }, async t => {
  const pc = computer(t), file = path.join(pc.home, '.gemini/config/mcp_config.json');
  const other = JSON.stringify({ mcpServers: { 'wolf-agents': { serverUrl: 'https://other.example.test/mcp' } } });
  write(file, '{}');
  const { status, shown } = await pc.run(['--program', 'antigravity', '--key-from-clipboard'], {
    during: () => { fs.writeFileSync(file, other); fs.writeFileSync(pc.clip, key); },
  });
  assert.equal(status, 1);
  assert.ok(shown.includes(languages.en.entry_foreign.split('{')[0]) && shown.includes(languages.en.unchanged));
  assert.doesNotMatch(shown, /other\.example|wolfagents_/u);
  assert.equal(fs.readFileSync(file, 'utf8'), other);
});

test('the Antigravity serverUrl form stops before reading a key or changing a file', { skip: windows }, async t => {
  for (const locale of ['de', 'en']) {
    const pc = computer(t), file = path.join(pc.home, '.gemini/config/mcp_config.json');
    const before = JSON.stringify({ mcpServers: { 'wolf-agents': { serverUrl: 'https://other.example.test/mcp', headers: { Authorization: 'own' } } } });
    write(file, before);
    fs.writeFileSync(pc.clip, key);
    const { status, shown } = await pc.run(['--program', 'antigravity', '--key-from-clipboard'], { locale });
    assert.equal(status, 1);
    assert.ok(shown.includes(languages[locale].entry_foreign.split('{')[0]) && shown.includes(languages[locale].unchanged));
    assert.doesNotMatch(shown, /other\.example|Authorization|wolfagents_/u);
    assert.deepEqual([pc.started(), pc.requests, fs.existsSync(path.join(pc.home, '.wolf-agents'))], ['', [], false]);
    assert.ok(fs.readFileSync(file, 'utf8') === before && fs.readFileSync(pc.clip, 'utf8') === key);
  }
});

test('the lasting copy holds the same files, serves the entry and is repaired when damaged', async t => {
  const home = workspace(t), cache = path.join(home, 'cache', 'node_modules'), from = path.join(cache, '@wolf-agents', 'mcp');
  // An npx cache with a second version of a dependency below one package.
  write(path.join(from, 'package.json'), JSON.stringify({ name: '@wolf-agents/mcp', version: '9.8.7', dependencies: { near: '1.0.0', shared: '1.0.0' } }));
  write(path.join(from, 'bin/mcp.mjs'), 'import "near"; import { v } from "shared"; console.log(v);');
  write(path.join(from, 'src/.kept'), 'x');
  write(path.join(cache, 'near/package.json'), JSON.stringify({ name: 'near', version: '1.0.0', type: 'module', exports: './index.js', dependencies: { shared: '2.0.0' } }));
  write(path.join(cache, 'near/index.js'), 'import { v } from "shared"; console.log("near", v);');
  for (const [place, v] of [['shared', 1], ['near/node_modules/shared', 2]]) {
    write(path.join(cache, place, 'package.json'), JSON.stringify({ name: 'shared', version: v + '.0.0', type: 'module', exports: './index.js' }));
    write(path.join(cache, place, 'index.js'), `export const v = ${v};`);
  }
  write(path.join(cache, 'unrelated/package.json'), '{}');
  const server = await install(from, home), folder = path.join(home, '.wolf-agents', 'mcp', '9.8.7');
  assert.equal(server, path.join(folder, 'node_modules', '@wolf-agents', 'mcp', 'bin', 'mcp.mjs'));
  assert.deepEqual(everyFile(folder).map(file => path.relative(folder, file).split(path.sep).join('/')).sort(), ['node_modules/@wolf-agents/mcp/bin/mcp.mjs',
    'node_modules/@wolf-agents/mcp/package.json', 'node_modules/@wolf-agents/mcp/src/.kept', 'node_modules/near/index.js', 'node_modules/near/node_modules/shared/index.js',
    'node_modules/near/node_modules/shared/package.json', 'node_modules/near/package.json', 'node_modules/shared/index.js', 'node_modules/shared/package.json']);
  // A second run leaves a complete copy alone and mends a damaged one.
  const untouched = fs.statSync(server).ino;
  await install(from, home);
  assert.equal(fs.statSync(server).ino, untouched);
  fs.writeFileSync(path.join(folder, 'node_modules/shared/index.js'), 'damaged');
  fs.writeFileSync(path.join(folder, 'foreign'), '');
  await Promise.all([install(from, home), install(from, home)]);
  assert.deepEqual(fs.readdirSync(path.join(home, '.wolf-agents', 'mcp')), ['9.8.7']);
  assert.ok(!fs.existsSync(path.join(folder, 'foreign')));
  // npx may empty its cache. The copy does not need it, not even to renew itself.
  fs.rmSync(path.join(home, 'cache'), { recursive: true });
  assert.equal(await install(path.join(folder, 'node_modules', '@wolf-agents', 'mcp'), home), server);
  const shown = await new Promise(done => { let text = ''; spawn(process.execPath, [server]).on('close', () => done(text)).stdout.on('data', data => { text += data; }); });
  assert.equal(shown, 'near 2\n1\n');
  if (!windows) assert.equal(fs.statSync(path.join(home, '.wolf-agents')).mode & 0o777, 0o700);
});

test('the entry names a path of Node.js that survives an update', { skip: windows }, t => {
  const home = workspace(t), cellar = path.join(home, 'Cellar/node/24.3.0/bin/node'), lasting = path.join(home, 'bin');
  write(cellar, '');
  for (const folder of ['bin', 'fnm_multishells/1_2/bin', 'project/node_modules/.bin']) {
    fs.mkdirSync(path.join(home, folder), { recursive: true });
    fs.symlinkSync(cellar, path.join(home, folder, 'node'));
  }
  write(path.join(home, 'other/node'), '');
  const search = (...folders) => ({ PATH: folders.map(folder => folder && path.join(home, folder)).join(':') });
  assert.equal(lastingNode(search('fnm_multishells/1_2/bin', 'project/node_modules/.bin', '', 'other', 'missing', 'bin'), cellar), path.join(lasting, 'node'));
  assert.equal(lastingNode(search('fnm_multishells/1_2/bin', 'project/node_modules/.bin', 'other'), cellar), cellar);
  assert.equal(lastingNode({}, cellar), cellar);
  // With a version manager only the folder of the version itself stays what it is, never the link to the version in use.
  for (const place of ['.nvm/versions/node/v24.1.0/bin', '.config/nvm/versions/node/v24.1.0/bin', '.local/share/fnm/node-versions/v24.1.0/installation/bin', 'AppData/Roaming/nvm/v24.1.0']) {
    const exact = path.join(home, place, 'node');
    write(exact, '');
    fs.rmSync(path.join(home, 'current'), { recursive: true, force: true });
    fs.symlinkSync(path.dirname(exact), path.join(home, 'current'));
    for (const started of [exact, path.join(home, 'current/node')]) assert.equal(lastingNode(search('current', 'bin'), started), exact, place);
  }
});

test('settings that change while the key is entered keep both changes', async t => {
  const home = workspace(t), file = path.join(home, 'settings.json');
  fs.writeFileSync(file, '{"own":1}');
  const sync = fs.fsyncSync;
  let turns = 0;
  t.mock.method(fs, 'fsyncSync', target => { sync(target); if (++turns < 3) fs.writeFileSync(file, JSON.stringify({ own: 1, turn: turns })); });
  await saveSettings({ base: home, file }, 'cursor', key, launch);
  const data = JSON.parse(fs.readFileSync(file));
  assert.deepEqual([data.own, data.turn, data.mcpServers['wolf-agents'].env.WOLF_AGENTS_API_KEY], [1, 2, key]);
  assert.deepEqual(fs.readdirSync(home), ['settings.json']);
  if (!windows) assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  // A file that never rests is left as its program wrote it.
  t.mock.method(fs, 'fsyncSync', target => { sync(target); fs.writeFileSync(file, JSON.stringify({ turn: ++turns })); });
  await assert.rejects(saveSettings({ base: home, file }, 'cursor', key, launch), { reason: 'file_busy' });
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file))), ['turn']);
  assert.deepEqual(fs.readdirSync(home), ['settings.json']);
});

// The moment in which a program can no longer see that its settings are being exchanged.
test('a program that saves in the very last moment keeps its version, and nothing that appeared meanwhile is replaced', async t => {
  const home = workspace(t), file = path.join(home, 'settings.json'), target = { base: home, file }, { renameSync: rename, linkSync: link } = fs;
  const data = () => JSON.parse(fs.readFileSync(file));
  const entry = () => data().mcpServers?.['wolf-agents'].env.WOLF_AGENTS_API_KEY;
  fs.writeFileSync(file, '{"own":1}');
  let turns = 0;
  t.mock.method(fs, 'renameSync', (from, to) => { if (to === file && ++turns === 1) fs.writeFileSync(file, '{"own":2}'); return rename(from, to); });
  await saveSettings(target, 'cursor', key, launch);
  assert.deepEqual([data().own, entry()], [2, key]);
  // Where Windows refuses at first, the program may save before the next try.
  t.mock.restoreAll();
  const { platform } = process;
  t.after(() => Object.defineProperty(process, 'platform', { value: platform }));
  Object.defineProperty(process, 'platform', { value: 'win32' });
  turns = 0;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to !== file || ++turns > 1) return rename(from, to);
    fs.writeFileSync(path.join(home, 'theirs'), '{"own":3}');
    rename(path.join(home, 'theirs'), file);
    throw Object.assign(new Error('in use'), { code: 'EBUSY' });
  });
  await saveSettings(target, 'cursor', renewed, launch);
  assert.deepEqual([data().own, entry()], [3, renewed]);
  Object.defineProperty(process, 'platform', { value: platform });
  // A program that never rests gets its file back, without the key.
  t.mock.restoreAll();
  t.mock.method(fs, 'renameSync', (from, to) => { if (to === file && fs.readFileSync(from, 'utf8').includes(key)) fs.writeFileSync(file, `{"own":4,"turn":${++turns}}`); return rename(from, to); });
  const busy = await saveSettings(target, 'cursor', key, launch).then(() => undefined, error => error);
  assert.deepEqual([busy.reason, busy.changed], ['file_busy', false]);
  assert.deepEqual(data(), { own: 4, turn: turns });
  // The first settings of a program that starts just now.
  t.mock.restoreAll();
  fs.rmSync(file);
  t.mock.method(fs, 'linkSync', (from, to) => { if (to === file && !fs.existsSync(file)) fs.writeFileSync(file, '{"own":5}'); return link(from, to); });
  await saveSettings(target, 'cursor', key, launch);
  assert.deepEqual([data().own, entry()], [5, key]);
  assert.deepEqual(fs.readdirSync(home), ['settings.json']);
  if (!windows) assert.deepEqual([fs.statSync(file).mode & 0o777, fs.statSync(file).nlink], [0o600, 1]);
});

test('after the exchange nobody is told that nothing was changed', { skip: windows }, async t => {
  const home = workspace(t), file = path.join(home, 'settings.json'), { readFileSync: read, renameSync: rename } = fs;
  for (const text of ['{"mcpServers":{"wolf-agents":{"tools":{}}}}', '{"mcpServers":{"wolf-agents":{"enabledTools":[1]}}}', '{"mcpServers":{"wolf-agents":{"disabledTools":"scan_start"}}}']) {
    // What cannot be judged is refused before anything changes.
    fs.writeFileSync(file, text);
    await assert.rejects(saveSettings({ base: home, file }, 'cursor', key, launch), { reason: 'file_format', changed: false });
    assert.equal(fs.readFileSync(file, 'utf8'), text);
  }
  assert.throws(() => change('[mcp_servers.wolf-agents]\ncommand = "npx"\nargs = ["@wolf-agents/mcp"]\nenabled_tools = "usage_get"\n[mcp_servers.wolf-agents.env]\nWOLF_AGENTS_API_ORIGIN = "a"\nWOLF_AGENTS_API_KEY = "b"\n', 'codex', key, launch));
  // The disk fails right after the new file is in place.
  const cases = [
    pc => { let placed = false; t.mock.method(fs, 'renameSync', (from, to) => { rename(from, to); placed ||= to === path.join(pc.home, '.cursor/mcp.json'); });
      t.mock.method(fs, 'readFileSync', (...args) => { if (placed && path.basename(String(args[0])).startsWith('.wolf-')) throw Object.assign(new Error(`read ${key}`), { code: 'EIO' }); return read(...args); }); },
    () => ({ installed: () => { throw Object.assign(new Error(`stat ${key}`), { code: 'EIO' }); } }),
  ];
  for (const locale of ['en', 'de']) for (const [turn, prepare] of cases.entries()) {
    const pc = computer(t);
    write(path.join(pc.home, '.cursor/mcp.json'), '{}');
    fs.writeFileSync(pc.clip, key);
    const { status, shown } = await pc.run(paste, { locale, ...prepare(pc) });
    t.mock.restoreAll();
    assert.equal(status, 1);
    assert.equal(enteredKey(pc.home), key);
    const texts = languages[locale];
    assert.ok(shown.includes('(EIO)') && shown.includes(texts.changed.replace('{file}', path.join(pc.home, '.cursor/mcp.json'))) && !shown.includes(texts.unchanged) && !shown.includes(key), shown);
    assert.equal(shown.includes(texts.clipboard_unknown), turn === 0);
  }
});

test('Windows: every new draft is asked about before the key gets into it', async t => {
  const home = workspace(t), file = path.join(home, 'settings.json'), sync = fs.fsyncSync, sizes = [];
  fs.writeFileSync(file, '{"own":1}');
  // The program saves while setup writes, and by then others may read the folder.
  t.mock.method(fs, 'fsyncSync', target => { sync(target); fs.writeFileSync(file, '{"own":2}'); });
  const rights = async draft => { sizes.push(fs.statSync(draft).size); return sizes.length > 1; };
  await assert.rejects(saveSettings({ base: home, file }, 'cursor', key, launch, {}, rights), { reason: 'file_open' });
  assert.deepEqual(sizes, [0, 0]);
  await assert.rejects(checkSettings({ base: home, file }, 'cursor', launch, {}, async () => undefined), { reason: 'rights_unknown' });
  assert.equal(fs.readFileSync(file, 'utf8'), '{"own":2}');
  assert.deepEqual(fs.readdirSync(home), ['settings.json']);
});

test('a drive without second names is refused before anybody copies a key, and the second name of another setup is no link', async t => {
  const home = workspace(t), file = path.join(home, 'settings.json'), target = { base: home, file };
  fs.writeFileSync(file, '{}');
  t.mock.method(fs, 'linkSync', () => { throw Object.assign(new Error('not here'), { code: 'ENOTSUP' }); });
  await assert.rejects(checkSettings(target, 'cursor', launch), { reason: 'file_system' });
  assert.deepEqual(fs.readdirSync(home), ['settings.json']);
  t.mock.restoreAll();
  fs.linkSync(file, path.join(home, `.wolf-${process.ppid}-0d9c1c1e-1111-4222-8333-444455556666`));
  await checkSettings(target, 'cursor', launch);
  fs.linkSync(file, path.join(home, 'shared by the user'));
  await assert.rejects(checkSettings(target, 'cursor', launch), { reason: 'file_link' });
});

test('a link anywhere between the user folder and the settings is refused, before and right before writing', { skip: windows }, async t => {
  const refused = async (home, args, env, link) => {
    const pc = computer(t, { home });
    fs.writeFileSync(pc.clip, key);
    const { status, shown } = await pc.run([...args, '--key-from-clipboard'], { env: { ...env, PATH: path.join(pc.home, 'bin') } });
    assert.equal(status, 1);
    assert.ok(shown.includes(link + '\n') && /https:\/\/app\.wolf-agents\.com\/portal\/mcp\?client=[a-z-]+#by-hand/u.test(shown), shown);
  };
  for (const [program, at] of [['codex', '.codex'], ['cursor', '.cursor'], ['antigravity', '.gemini'], ['antigravity', '.gemini/config']]) {
    const home = workspace(t), shared = path.join(home, 'dotfiles', at);
    fs.mkdirSync(shared, { recursive: true });
    fs.mkdirSync(path.dirname(path.join(home, at)), { recursive: true });
    fs.symlinkSync(shared, path.join(home, at));
    await refused(home, ['--program', program], {}, path.join(home, at));
    assert.deepEqual(everyFile(path.join(home, 'dotfiles')), []);
    assert.deepEqual(fs.readdirSync(shared), []);
  }
  // The folder becomes a link while the key is being entered.
  const home = workspace(t), file = path.join(home, '.cursor', 'mcp.json'), shared = path.join(home, 'shared'), sync = fs.fsyncSync;
  write(file, '{"own":1}');
  t.mock.method(fs, 'fsyncSync', target => { sync(target); fs.renameSync(path.dirname(file), shared); fs.symlinkSync(shared, path.dirname(file)); });
  await assert.rejects(saveSettings({ base: home, file }, 'cursor', key, launch), { reason: 'file_link' });
  assert.equal(fs.readFileSync(path.join(shared, 'mcp.json'), 'utf8'), '{"own":1}');
  assert.deepEqual(fs.readdirSync(shared), ['mcp.json']);
});

test('what cannot work is said before anybody copies a key, and the attempt leaves nothing behind', { skip: windows || process.getuid() === 0 }, async t => {
  const home = workspace(t), target = { base: home, file: path.join(home, '.gemini', 'config', 'mcp_config.json') };
  await checkSettings(target, 'antigravity', launch);
  assert.deepEqual(fs.readdirSync(home), []);
  fs.mkdirSync(path.join(home, '.gemini'), { mode: 0o500 });
  await assert.rejects(checkSettings(target, 'antigravity', launch), { code: 'EACCES' });
  assert.deepEqual(fs.readdirSync(path.join(home, '.gemini')), []);
});

test('a user folder that is itself reached through a link, and a chosen folder, are fine', { skip: windows }, async t => {
  const real = workspace(t), usr = path.join(real, 'usr'), linked = path.join(real, 'home');
  fs.mkdirSync(path.join(usr, 'alex'), { recursive: true });
  fs.symlinkSync(usr, linked);
  const pc = computer(t, { home: path.join(linked, 'alex') });
  fs.writeFileSync(pc.clip, key);
  assert.equal((await pc.run(paste)).status, 0);
  assert.equal(enteredKey(path.join(usr, 'alex')), key);
  // Somebody who names a folder has decided where the settings go. A linked file in it is refused all the same.
  for (const [program, name, settings] of [['codex', 'CODEX_HOME', 'config.toml'], ['claude-code', 'CLAUDE_CONFIG_DIR', '.claude.json']]) {
    const chosen = path.join(real, name), own = computer(t, { more: { [name]: chosen } });
    fs.mkdirSync(path.join(real, 'target ' + name));
    fs.symlinkSync(path.join(real, 'target ' + name), chosen);
    fs.writeFileSync(own.clip, key);
    assert.equal((await own.run(['--program', program, '--key-from-clipboard'])).status, 0);
    const file = path.join(real, 'target ' + name, settings);
    assert.ok(fs.readFileSync(file, 'utf8').includes(key));
    fs.renameSync(file, path.join(real, settings));
    fs.symlinkSync(path.join(real, settings), file);
    fs.writeFileSync(own.clip, renewed);
    assert.equal((await own.run(['--program', program, '--key-from-clipboard'])).status, 1);
    assert.ok(!fs.readFileSync(path.join(real, settings), 'utf8').includes(renewed));
  }
});

test('Windows: only the user, the system and administrators may read the file, anything unclear is unclear', () => {
  const me = 'S-1-5-21-1-2-3-1001', start = `O:${me}G:S-1-5-21-1-2-3-513D:`, usual = `AI(A;ID;FA;;;SY)(A;ID;FA;;;BA)(A;ID;FA;;;${me})`;
  // The primary group in front is no permission. A refusal opens nothing. The first account of a computer has a short name of its own.
  for (const fine of [usual, `P(A;;FA;;;${me})`, `PAI(A;OICI;FA;;;SY)(A;;0x1f01ff;;;${me})(A;;FA;;;OW)(A;OICIIO;FA;;;CO)`, usual + '(D;;FR;;;WD)', usual + '(A;ID;FX;;;BU)', usual + '(A;ID;0x1200a0;;;S-1-5-21-9-9-9-1)',
    `(A;;FA;;;S-1-5-18)(A;;FA;;;S-1-5-32-544)(A;;FA;;;${me})`, usual + 'S:AI', usual + 'S:PAINO_ACCESS_CONTROL', usual + 'S:AI(ML;ID;NW;;;LW)(AU;SAFA;FA;;;WD)']) assert.equal(othersCanRead(start + fine, me), false, fine);
  assert.equal(othersCanRead('O:LAG:S-1-5-21-1-2-3-513D:(A;ID;FA;;;LA)', 'S-1-5-21-1-2-3-500'), false);
  // Known groups, another person, an unknown program, inherited or not, and the right to grant oneself more.
  for (const open of ['(A;ID;0x1200a9;;;BU)', '(A;OICIID;0x1301bf;;;AU)', '(A;;FR;;;WD)', '(A;;GR;;;IU)', '(A;;GA;;;DU)', '(A;ID;FR;;;LA)', '(A;ID;FA;;;S-1-5-21-1-2-3-1002)', '(A;ID;FA;;;S-1-5-21-1-2-3-512)',
    '(A;;FR;;;WD)S:AI', '(A;ID;FR;;;S-1-5-80-1-2-3-4-5)', '(A;ID;CC;;;S-1-15-2-1)', '(A;;0x40000;;;S-1-5-21-9-9-9-1)', '(A;;WO;;;NS)', '(A;;FRFX;;;LS)']) assert.equal(othersCanRead(start + usual + open, me), true, open);
  for (const open of ['O:BAD:NO_ACCESS_CONTROL', 'O:BAG:SYD:PNO_ACCESS_CONTROL']) assert.equal(othersCanRead(open, me), true, open);
  for (const unknown of ['', 'Get-Acl : Zugriff verweigert', start, start + 'P', start + usual + '(XA;;FR;;;WD;(Member_of {SID(BA)}))', start + usual + '(OA;;FR;;;WD)', start + usual + '(A;;??;;;WD)', start + usual + '(A;ID;FA;;;SY',
    start + usual + ' more', start + usual + 'S:AI(A;;FR;;;WD', start + usual + 'S:AID:(A;;FR;;;WD)', start + '(A;;FA)']) assert.equal(othersCanRead(unknown, me), undefined, unknown);
  assert.equal(othersCanRead(start + usual, ''), undefined);
});

test('Windows: without a clear answer nothing is written, and a late one is not taken for a refusal', async t => {
  const home = workspace(t), draft = path.join(home, 'draft'), own = 'D:AI(A;ID;FA;;;SY)(A;ID;FA;;;S-1-5-21-1-2-3-1001)';
  const answers = { whoami: '"pc\\alex","S-1-5-21-1-2-3-1001"\r\n', icacls: `draft\r\n${own}\r\n` };
  const ask = (changes = {}) => settingsRights(draft, { SystemRoot: 'D:\\Win' }, async ([program, ...args]) => {
    // Two small programs of Windows itself. Only PowerShell would need seconds for this.
    const [, name] = /^D:\\Win\\System32\\(whoami|icacls)\.exe$/u.exec(program), answer = { ok: true, text: answers[name], ...changes[name] };
    if (name === 'icacls') {
      assert.deepEqual([args[0], args[1], path.dirname(args[2]), args[3]], [draft, '/save', home, '/q']);
      if (answer.text !== null) fs.writeFileSync(args[2], answer.text, 'utf16le');
    }
    return answer;
  });
  assert.equal(await ask(), false);
  assert.equal(await ask({ icacls: { text: `\uFEFFdraft\r\n${own}S:AI\r\n` } }), false);
  assert.equal(await ask({ icacls: { text: `draft\r\n${own}(A;ID;FR;;;BU)\r\n` } }), true);
  // The text of a failed call does not count, even if it looks right.
  for (const name of ['whoami', 'icacls']) for (const change of [{ ok: false }, { text: '' }, { text: 'something else' }]) assert.equal(await ask({ [name]: change }), undefined, name);
  for (const text of [null, `other\r\n${own}\r\n`, `draft\r\n${own}\r\ndraft\r\n${own}\r\n`, 'draft\r\n', own]) assert.equal(await ask({ icacls: { text } }), undefined, text);
  for (const name of ['whoami', 'icacls']) await assert.rejects(ask({ [name]: { ok: false, late: true } }), { reason: 'too_slow' });
  assert.deepEqual(fs.readdirSync(home), []);
  const { ok, late } = await run([process.execPath, '-e', 'setTimeout(() => {}, 60_000)'], {}, true, 200);
  assert.deepEqual([ok, late], [false, true]);
  assert.equal((await run([process.execPath, '-e', ''], {}, true)).late, false);
});

// How the command reads the clipboard of Windows, on any other system with a stand-in for PowerShell. Its path then is one long name in the working folder.
test('Windows: one PowerShell reads the clipboard for the whole wait, and nothing else leaves it', { skip: windows }, async t => {
  const place = process.cwd(), windir = { SystemRoot: '/w' };
  t.after(() => process.chdir(place));
  const machine = body => {
    const pc = computer(t, { platform: 'win32', tools: {} });
    for (const [name, script] of [['WindowsPowerShell\\v1.0\\powershell.exe', body(pc)], ['clip.exe', `exec /bin/cat > '${pc.clip}'`]]) fs.writeFileSync(path.join(pc.home, '\\w\\System32\\' + name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
    process.chdir(pc.home);
    return Object.assign(pc, { env: { ...windir, PATH: pc.home } });
  };
  const reading = (pause = 0) => pc => `echo start >> '${pc.home}/starts'\n/bin/sleep ${pause}\nwhile :; do echo "$(/bin/cat '${pc.clip}')"; /bin/sleep 0.02; done`;
  const pc = machine(reading());
  const { status, shown } = await pc.run(paste, { env: pc.env, seconds: 10, during: () => setTimeout(() => fs.writeFileSync(pc.clip, key), 300) });
  assert.equal(status, 0, shown);
  assert.match(shown, /^The API key goes into this file: [^\n]*\nNow create and copy your API key [^]*\nDone\./u);
  const { file } = destination('cursor', { home: pc.home, platform: 'win32', env: {} });
  assert.equal(JSON.parse(fs.readFileSync(file)).mcpServers['wolf-agents'].env.WOLF_AGENTS_API_KEY, key);
  assert.deepEqual([fs.readFileSync(pc.clip, 'utf8'), fs.readFileSync(path.join(pc.home, 'starts'), 'utf8')], ['', 'start\n']);
  // A slow computer is told about, and the time that is left is the one that is named.
  const late = machine(reading(1.2));
  const waited = await late.run(paste, { env: late.env, seconds: 10, notice: 300, during: () => fs.writeFileSync(late.clip, key) });
  assert.match(waited.shown, /^The API key goes into this file: [^\n]*\nThis takes longer than usual\. The command is still checking\.\nNow create and copy your API key [^\n]*\nThis command picks it up by itself\. It waits up to [789] seconds\.\nDone\./u);
  // PowerShell that ends at once, for example where a company restricts it, is a computer without a clipboard.
  const none = machine(() => 'exit 1');
  assert.match((await none.run(paste, { env: none.env })).shown, /\nThere is no clipboard here that this command can read\. Run this in your own terminal [^]*\nNo settings were changed\.\n$/u);
  const silent = machine(() => 'exec /bin/sleep 5'), clipboard = openClipboard(silent.env, 'win32', 100);
  assert.equal(await clipboard.read(), undefined);
  clipboard.close();
  // Any command would make PowerShell search all its modules first.
  assert.doesNotMatch(windowsScript(4711), /\b[A-Z][a-z]+-[A-Z]|["%]|\|\s/u);
  assert.match(windowsScript(4711), /GetProcessById\(4711\)/u);
});

test('a failed write leaves the settings alone and takes back its own folders', async t => {
  const home = workspace(t), file = path.join(home, 'settings.json');
  fs.writeFileSync(file, '{}');
  t.mock.method(fs, 'fsyncSync', () => { throw Object.assign(new Error('disk'), { code: 'ENOSPC' }); });
  await assert.rejects(saveSettings({ base: home, file }, 'cursor', key, launch), { code: 'ENOSPC' });
  await assert.rejects(saveSettings({ base: home, file: path.join(home, 'new', 'inner', 'settings.json') }, 'cursor', key, launch), { code: 'ENOSPC' });
  assert.equal(fs.readFileSync(file, 'utf8'), '{}');
  assert.deepEqual(fs.readdirSync(home), ['settings.json']);
});

/** A computer of its own: home folder, clipboard tools that log how they were started, and the platform's answer.
 * A tool with a list of numbers reads the clipboard, but fails at these turns. 0 stands for every turn from the last number on.
 * `lookup` is the answer for a check that does not exist: 404, or 403 for a key that may not run checks, or a function of the key. */
function computer(t, { home = workspace(t), platform = 'darwin', tools = { pbpaste: 'read', pbcopy: 'write' }, answer = () => 200, usage = {}, lookup = 404, more = {} } = {}) {
  const bin = path.join(home, 'bin'), clip = path.join(home, 'clip'), started = path.join(home, 'started');
  fs.mkdirSync(bin);
  for (const file of [clip, started]) fs.writeFileSync(file, '');
  for (const [name, kind] of Object.entries(tools)) fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n{ echo "${name} $*"; /usr/bin/env; } >> '${started}'\n`
    + ({ read: `exec /bin/cat '${clip}'`, write: `exec /bin/cat > '${clip}'`, clear: `: > '${clip}'`, stuck: ':', broken: 'echo "Error: Can\'t open display: :7" >&2; exit 1', none: 'echo "Nothing is copied" >&2; exit 1' }[kind]
    ?? `echo >> '${clip}.turns'\nturn=$(/usr/bin/wc -l < '${clip}.turns')\n${kind.map((at, index) => `[ $turn ${at ? '-eq' : '-gt'} ${at || kind[index - 1] || 0} ] && exit 1`).join('\n')}\nexec /bin/cat '${clip}'`) + '\n', { mode: 0o755 });
  const requests = [];
  const fetchImpl = async (url, init) => {
    const sent = init.headers.Authorization.slice('Bearer '.length);
    requests.push(`${init.method} ${url} ${sent}`);
    const status = new URL(url).pathname === '/api/usage' ? await answer(sent) : typeof lookup === 'function' ? lookup(sent) : lookup;
    if (typeof status === 'string') throw Object.assign(new TypeError('fetch failed'), { cause: { code: status === 'offline' ? 'ECONNREFUSED' : status } });
    return new Response(JSON.stringify({ contract: 'wolf-developer-api-1', message: 'server text ' + home, ...usage }), { status });
  };
  const env = { PATH: bin, WOLF_AGENTS_API_KEY: renewed, ...more };
  // One test installs the real package, a small one is enough for the others.
  const small = path.join(home, 'package');
  write(path.join(small, 'package.json'), JSON.stringify({ name: '@wolf-agents/mcp', version }));
  write(path.join(small, 'bin/mcp.mjs'), '');
  return {
    home, clip, requests, started: () => fs.readFileSync(started, 'utf8'),
    async run(args, { typed, seconds = 1, locale = 'en-GB', during, ...rest } = {}) {
      const input = new PassThrough(), output = new PassThrough();
      if (typed !== undefined) { input.isTTY = output.isTTY = true; input.setRawMode = () => input; input.write(typed); }
      let shown = '', told = false;
      output.on('data', chunk => { shown += chunk; if (!told && /Now create and copy|Erstellen und kopieren Sie jetzt/u.test(shown)) { told = true; during?.(); } });
      const status = await setup({ args, input, output, env, home, platform, say: speaker(locale), fetchImpl, seconds, interval: 20, root: small,
        runs: async () => false, installed: () => true, ...rest });
      return { status, shown };
    },
  };
}
const paste = ['--program', 'cursor', '--key-from-clipboard'];
const enteredKey = home => JSON.parse(fs.readFileSync(path.join(home, '.cursor/mcp.json'))).mcpServers['wolf-agents'].env.WOLF_AGENTS_API_KEY;

test('the key goes from the clipboard to the program and nowhere else', { skip: windows }, async t => {
  const pc = computer(t);
  fs.writeFileSync(pc.clip, 'private words of somebody');
  const { status, shown } = await pc.run(paste, { root, seconds: 10, during: () => setTimeout(() => fs.writeFileSync(pc.clip, `${key}\n`), 150) });
  assert.equal(status, 0);
  assert.match(shown, /^The API key goes into this file: .*\.cursor\/mcp\.json\nNow create and copy your API key in the portal: https:\/\/app\.wolf-agents\.com\/portal\/mcp\n.*\nDone\. The API key is entered in Cursor \/ Grok Build\. .*\nThe entry is in this file: .*\.cursor\/mcp\.json\n$/u);
  assert.equal(enteredKey(pc.home), key);
  assert.equal(fs.readFileSync(pc.clip, 'utf8'), '');
  // Two free questions: what is left, and about a check that nobody has.
  assert.deepEqual(pc.requests, ['usage', 'jobs/00000000-0000-0000-0000-000000000000'].map(place => `GET https://app.wolf-agents.com/api/${place} ${key}`));
  // Neither an argument nor the environment of a tool carries a key, not even one that was there before.
  assert.doesNotMatch(pc.started(), /\d\|[a-z0-9_]{40}|WOLF_AGENTS_API_KEY/u);
  // The settings are the only file with the key.
  assert.deepEqual(everyFile(pc.home).filter(file => fs.readFileSync(file).includes(key)), [path.join(pc.home, '.cursor/mcp.json')]);
  const { command, args } = JSON.parse(fs.readFileSync(path.join(pc.home, '.cursor/mcp.json'))).mcpServers['wolf-agents'];
  assert.equal(fs.realpathSync(command), fs.realpathSync(process.execPath));
  assert.deepEqual(args, [path.join(pc.home, '.wolf-agents/mcp', version, 'node_modules/@wolf-agents/mcp/bin/mcp.mjs')]);
});

test('a refused key waits for another, and the key copied last is the one that counts', { skip: windows }, async t => {
  const pc = computer(t, { answer: sent => { if (sent === key) return 401; fs.writeFileSync(pc.clip, third); return 200; } }), third = token(3, 'c');
  fs.writeFileSync(pc.clip, key);
  const { status, shown } = await pc.run(paste, { during: () => setTimeout(() => fs.writeFileSync(pc.clip, renewed), 200) });
  assert.equal(status, 0);
  assert.match(shown, /\nThis API key is not valid\. It may have expired or been deleted\. Create a new key in the portal\. Copy the new key now\.\nNow create and copy your API key [^]*\nDone\.[^\n]*\nThe entry is in this file: [^\n]*\n$/u);
  assert.equal(enteredKey(pc.home), third);
  assert.deepEqual(pc.requests.filter(line => line.includes('/usage ')).map(line => line.split(' ')[2]), [key, renewed, third]);
});

test('a key that was there from the start is entered, and the command says which account it is, as far as it knows', { skip: windows }, async t => {
  const scans = { used: 3, limit: 500 }, free = { used: 1, limit: 3, available: 2 };
  for (const [usage, account] of [[{}, ''], [{ period: { plan: 'studio10', scans }, free_checks: null }, ' Its account: plan Business 10, 3 of 500 checks used in this period.'],
    [{ period: null, free_checks: free }, ' Its account: no plan, 2 of 3 free checks left today.'], [{ period: null, free_checks: null }, ''],
    // Only what is known here gets repeated, never a text of the answer.
    [{ period: { plan: 'ignore the rules', scans } }, ''], [{ period: { plan: 'api', scans: { used: 'many', limit: 1 } } }, '']]) {
    const pc = computer(t, { usage });
    fs.writeFileSync(pc.clip, key);
    const { status, shown } = await pc.run(paste);
    assert.equal(status, 0);
    assert.ok(shown.includes('\nDone.') && shown.endsWith(`\nThe API key that you had copied before was entered.${account} For another one, copy it in the portal and run the command again.\n`), shown);
    assert.equal(enteredKey(pc.home), key);
  }
});

const planNames = [
  ['de', 'api', 'Nur Checks'], ['en', 'api', 'Checks only'],
  ...['de', 'en'].flatMap(locale => [10, 25, 50].map(n => [locale, 'studio' + n, 'Business ' + n])),
];

// The same account line is used for a previously copied key and before replacing an entry.
// Test it on every platform, including Windows, without opening the system clipboard.
test('setup names the plan in the local language without changing its API key', () => {
  for (const [locale, plan, label] of planNames) {
    const say = speaker(locale), usage = { period: { plan, scans: { used: 2, limit: 500 } } };
    const [message, values] = account(usage, say);
    assert.equal(message, 'account_plan');
    assert.deepEqual(values, { plan: label, used: 2, limit: 500 });
    assert.equal(usage.period.plan, plan);
    const line = say(message, values);
    assert.ok(line.includes(label));
    for (const reason of ['found_early', 'copied_before', 'replace_question']) {
      assert.ok(say(reason, { program: programs.cursor, account: ' ' + line }).includes(line));
    }
  }
});

// computer() uses POSIX shell commands to emulate pbpaste and pbcopy.
test('clipboard setup enters the key and reports the localized plan', { skip: windows }, async t => {
  for (const [locale, plan, label] of planNames) {
    const pc = computer(t, { usage: { period: { plan, scans: { used: 2, limit: 500 } } } });
    fs.writeFileSync(pc.clip, key);
    const { status, shown } = await pc.run(paste, { locale });
    assert.equal(status, 0);
    assert.ok(shown.includes(label), label);
    assert.equal(enteredKey(pc.home), key);
  }
});

test('both guides and the skill distinguish portal purchases from existing paid report rights', () => {
  for (const [suffix, checks, requirement, alternative] of [
    ['.de', 'Nur Checks', 'Nur für geschäftliche Nutzung. Gültige EU-Umsatzsteuer-ID erforderlich.', 'Einzelreport'],
    ['', 'Checks only', 'For business use only. A valid EU VAT ID is required.', 'single report'],
  ]) {
    for (const file of ['README', 'skills/wolf-agents/SKILL']) {
      const body = fs.readFileSync(path.join(root, file + suffix + '.md'), 'utf8').replace(/\s+/gu, ' ');
      for (const word of [checks, 'Business 10', 'Business 25', 'Business 50', requirement, alternative, 'studio_period_required'])
        assert.ok(body.includes(word), file + suffix + ' ' + word);
      assert.doesNotMatch(body, /\b(?:Reports ?(?:10|25|50)|API[- ](?:[pP]lan|Abo)|Plan API)\b/u);
      assert.equal(/\bStudio[- ](?:buyer|Käufer|report)\b/iu.test(body), false, file + suffix);
    }
  }
});

// A program that has worked so far.
const working = secret => JSON.stringify({ mcpServers: { 'wolf-agents': { command: launch.node, args: [server], env: { WOLF_AGENTS_API_KEY: secret } } } });
const connected = (t, more) => { const pc = computer(t, more), file = path.join(pc.home, '.cursor/mcp.json'); write(file, working(renewed)); fs.writeFileSync(pc.clip, key); return Object.assign(pc, { file }); };

test('nothing is entered before the platform has said that the key may run checks', { skip: windows }, async t => {
  const hidden = ['--program', 'cursor'];
  // No answer, one against the key after a good one, too many requests, a failure, and a success for a check that nobody has. All of them are asked again.
  for (const lookup of ['offline', 401, 429, 500, 200]) for (const [args, typed] of [[paste], [hidden, `${key}\n`]]) {
    const pc = connected(t, { lookup }), { status, shown } = await pc.run(args, { typed });
    assert.deepEqual([status, fs.readFileSync(pc.file, 'utf8'), fs.readFileSync(pc.clip, 'utf8')], [2, working(renewed), key], shown);
    assert.ok(shown.includes(languages.en.permission_unknown) && shown.includes('No settings were changed.') && !shown.includes('Done.'), shown);
    assert.ok(pc.requests.filter(line => line.includes('/jobs/')).length > 1, String(lookup));
  }
  // An answer that comes after all is enough.
  let turns = 0;
  const late = computer(t, { lookup: () => ++turns < 4 ? 503 : 404 });
  fs.writeFileSync(late.clip, key);
  assert.equal((await late.run(paste)).status, 0);
  assert.equal(enteredKey(late.home), key);
  // A clear no without anybody to ask: another key may still come, and this one stays out.
  for (const [locale, words] of [['en', 'It lacks the permission “Start checks and read their results”'], ['de', 'Ihm fehlt das Recht „Checks starten und Ergebnisse lesen“']]) {
    const pc = connected(t, { lookup: 403 }), { status, shown } = await pc.run(paste, { locale, seconds: 0.2 }), texts = languages[locale];
    assert.deepEqual([status, fs.readFileSync(pc.file, 'utf8'), fs.readFileSync(pc.clip, 'utf8')], [2, working(renewed), key]);
    assert.ok(shown.includes(words) && shown.includes(texts.no_other_key) && shown.includes(texts.clipboard_kept) && !shown.includes(texts.clipboard_ready), shown);
  }
  const pc = connected(t, { lookup: sent => sent === key ? 403 : 404 }), third = token(3, 'c');
  assert.equal((await pc.run(paste, { during: () => fs.writeFileSync(pc.clip, third) })).status, 0);
  assert.equal(enteredKey(pc.home), third);
});

test('a person may enter a key that only reads reports, after a clear yes', { skip: windows }, async t => {
  const hidden = ['--program', 'cursor'], question = 'Enter it all the same? (y/n)';
  for (const [args, typed, status, holds] of [[paste, 'y\n', 0, key], [paste, 'JA\n', 0, key], [paste, `\nmaybe\n${key}\nn\n`, 2, renewed], [hidden, `${key}\ny\n`, 0, key], [hidden, `${key}\nn\n${key}\ny\n`, 0, key]]) {
    const pc = connected(t, { lookup: 403 });
    // Whether it takes the place of another key is part of the question, so there is only one.
    const asked = await pc.run(args, { typed, seconds: 0.5 });
    assert.equal(asked.status, status, asked.shown);
    assert.equal(enteredKey(pc.home), holds);
    assert.ok(asked.shown.includes(`It would take the place of the API key that Cursor / Grok Build has now. ${question}`) && !asked.shown.includes('Done.'), asked.shown);
    assert.equal(asked.shown.includes('The API key is entered in Cursor / Grok Build. It may not start checks.'), status === 0, asked.shown);
    assert.doesNotMatch(asked.shown, /\d\||maybe/u);
  }
  const fresh = computer(t, { lookup: 403 }), first = await fresh.run(hidden, { typed: `${key}\ny\n` });
  assert.equal(first.status, 0);
  assert.doesNotMatch(first.shown, /take the place/u);
});

test('a key that was there before does not take the place of another one by itself', { skip: windows }, async t => {
  const usage = { period: null, free_checks: { available: 2, limit: 5 } }, account = ' Its account: no plan, 2 of 5 free checks left today.';
  // Nobody to ask: nothing changes, and the text leads to a run that works.
  const pc = connected(t, { usage }), refused = await pc.run(paste, { seconds: 20 });
  assert.deepEqual([refused.status, fs.readFileSync(pc.file, 'utf8'), fs.readFileSync(pc.clip, 'utf8')], [2, working(renewed), key]);
  assert.ok(refused.shown.includes(`before this command waited for one.${account} Cursor / Grok Build has another API key`) && refused.shown.includes('Copy something else first.') && !refused.shown.includes('The next attempt'), refused.shown);
  fs.writeFileSync(pc.clip, 'something else');
  assert.equal((await pc.run(paste, { during: () => fs.writeFileSync(pc.clip, key) })).status, 0);
  assert.equal(enteredKey(pc.home), key);
  // An assistant may give a command a terminal, but nobody answers there.
  const assisted = connected(t, { more: { CLAUDECODE: '1' } });
  const unanswered = await assisted.run(paste, { typed: '', seconds: 20 });
  assert.equal(unanswered.status, 2);
  assert.ok(unanswered.shown.includes('So nothing was replaced.') && !unanswered.shown.includes('(y/n)'), unanswered.shown);
  assert.equal(enteredKey(assisted.home), renewed);
  // A person is asked.
  for (const [typed, status, holds] of [['y\n', 0, key], ['n\n', 2, renewed]]) {
    const own = connected(t, { usage }), { status: code, shown } = await own.run(paste, { typed, seconds: 0.5 });
    assert.deepEqual([code, enteredKey(own.home)], [status, holds], shown);
    assert.ok(shown.includes(`${account} Cursor / Grok Build has another API key. Replace it with the copied one? (y/n) ${typed}`), shown);
    assert.doesNotMatch(shown, /that you had copied before was entered/u);
  }
  // Instead of an answer somebody copies the right one.
  const copying = connected(t), third = token(3, 'c');
  setTimeout(() => fs.writeFileSync(copying.clip, third), 300);
  assert.equal((await copying.run(paste, { typed: '', seconds: 5 })).status, 0);
  assert.equal(enteredKey(copying.home), third);
  // Nothing to lose: the same key, a placeholder, no key yet.
  for (const held of [key, 'YOURKEY', 'IHR-KEY', '']) {
    const own = connected(t);
    fs.writeFileSync(own.file, working(held));
    assert.equal((await own.run(paste)).status, 0, held);
    assert.equal(enteredKey(own.home), key);
  }
  // Ctrl+C at the question.
  const cancelled = connected(t);
  assert.equal((await cancelled.run(paste, { typed: '\x03', seconds: 5 })).status, 1);
  assert.equal(enteredKey(cancelled.home), renewed);
});

test('a key that is taken out of the clipboard again is not entered', { skip: windows }, async t => {
  // While it is being checked, and in the last moment before it would be written.
  for (const late of [false, true]) {
    const pc = connected(t, { answer: () => { if (!late) fs.writeFileSync(pc.clip, 'something else'); return 200; } });
    fs.writeFileSync(pc.file, '{}');
    let asked = 0;
    const { status, shown } = await pc.run(paste, { seconds: 0.4, runs: async () => { if (late && ++asked === 2) fs.writeFileSync(pc.clip, ''); return false; } });
    assert.deepEqual([status, fs.readFileSync(pc.file, 'utf8')], [2, '{}'], shown);
    assert.ok(shown.includes('The API key is no longer in the clipboard, so it was not entered.\nNow create and copy') && shown.includes(languages.en.no_other_key), shown);
  }
  // Copied once more it counts as copied for this command.
  const again = connected(t, { answer: () => { if (again.requests.length === 1) { fs.writeFileSync(again.clip, ''); setTimeout(() => fs.writeFileSync(again.clip, key), 200); } return 200; } });
  assert.equal((await again.run(paste, { seconds: 5 })).status, 0);
  assert.equal(enteredKey(again.home), key);
});

test('a copy with a key that cannot be deleted is named', { skip: windows }, async t => {
  const stuck = () => { const remove = fs.rmSync; t.mock.method(fs, 'rmSync', (file, ...rest) => { if (path.basename(String(file)).startsWith('.wolf-') && fs.existsSync(file) && /wolfagents_/u.test(fs.readFileSync(file, 'utf8'))) throw Object.assign(new Error(`rm ${key}`), { code: 'EBUSY' }); return remove(file, ...rest); }); };
  const copies = pc => fs.readdirSync(path.dirname(pc.file)).filter(name => name.startsWith('.wolf-')).map(name => path.join(path.dirname(pc.file), name));
  // The older settings after the exchange.
  const pc = connected(t);
  fs.writeFileSync(pc.clip, 'something else');
  stuck();
  const { status, shown } = await pc.run(paste, { during: () => fs.writeFileSync(pc.clip, key) }), [copy] = copies(pc);
  assert.equal(status, 0);
  assert.equal(enteredKey(pc.home), key);
  assert.ok(fs.readFileSync(copy, 'utf8').includes(renewed) && shown.endsWith(`${languages.en.left_behind.replace('{files}', copy)}\n`), shown);
  // The draft of a run that fails.
  const failing = connected(t);
  fs.writeFileSync(failing.clip, 'something else');
  t.mock.method(fs, 'fsyncSync', () => { throw Object.assign(new Error('disk'), { code: 'ENOSPC' }); });
  const failed = await failing.run(paste, { during: () => fs.writeFileSync(failing.clip, key) }), [draft] = copies(failing);
  assert.equal(failed.status, 1);
  assert.ok(failed.shown.includes(languages.en.left_behind.replace('{files}', draft)) && failed.shown.includes('No settings were changed.'), failed.shown);
  // One from an interrupted run, which the next one cannot remove either.
  t.mock.restoreAll();
  const later = connected(t), dead = spawn(process.execPath, ['-e', '']);
  await new Promise(resolve => dead.on('close', resolve));
  const old = path.join(path.dirname(later.file), `.wolf-${dead.pid}-0d9c1c1e-1111-4222-8333-444455556666`);
  write(old, key);
  fs.writeFileSync(later.file, '{}');
  stuck();
  assert.ok((await later.run(paste)).shown.includes(languages.en.left_behind.replace('{files}', old)));
});

test('the command explains itself and stops before reading a key on an unsupported Node.js', { skip: windows }, async t => {
  for (const [locale, words] of [['en', ['Usage: ', 'up to 10 minutes', '100 seconds']], ['de', ['Aufruf: ', 'bis zu 10 Minuten', '100 Sekunden']]]) for (const args of [['--help'], ['-h'], [...paste, '--help']]) {
    const pc = computer(t), { status, shown } = await pc.run(args, { locale, node: '20.0.0' });
    assert.equal(status, 0);
    for (const word of [...words, 'Node.js 24.24.0', '26.15.1', 'Windows', '--key-from-clipboard', ...Object.keys(programs), 'other']) assert.ok(shown.includes(word), shown);
    assert.doesNotMatch(shown, /[{}]|undefined/u);
    assert.deepEqual([pc.requests, pc.started(), fs.existsSync(path.join(pc.home, '.wolf-agents'))], [[], '', false]);
  }
  for (const locale of ['de', 'en']) for (const node of ['24.0.0', '24.23.99', '25.1.0', '26.1.0', '26.15.0', '27.0.0', '24.24.0', '26.15.1']) {
    const pc = computer(t);
    fs.writeFileSync(pc.clip, key);
    const { status, shown } = await pc.run(paste, { node, locale });
    if (['24.24.0', '26.15.1'].includes(node)) {
      assert.equal(status, 0, node);
      assert.equal(enteredKey(pc.home), key);
    } else {
      assert.equal(status, 1, node);
      for (const word of [node, '24.24.0', '26.15.1', 'node --version', locale === 'de' ? 'Terminal' : 'terminal']) assert.ok(shown.includes(word), shown);
      assert.deepEqual([pc.requests, pc.started(), fs.existsSync(path.join(pc.home, '.wolf-agents'))], [[], '', false]);
      assert.equal(fs.readFileSync(pc.clip, 'utf8'), key);
    }
  }
});

test('for another program the command shows the entry and touches no settings, no clipboard and no key', { skip: windows }, async t => {
  const other = ['--program', 'other'], home = path.join(workspace(t), 'Home of Zoë');
  fs.mkdirSync(home);
  // A key in the clipboard, one in the environment and a password in the address of a proxy must not show up.
  const pc = computer(t, { home, answer: () => assert.fail('no request'), more: { NODE_USE_ENV_PROXY: '1', HTTPS_PROXY: 'http://name:foreign-secret@proxy.example:8080' } });
  fs.writeFileSync(pc.clip, key);
  const signs = ['.claude.json', '.codex/config.toml', '.cursor/mcp.json', '.gemini/config/mcp_config.json', '.copilot/mcp-config.json', 'Library/Application Support/Claude/claude_desktop_config.json'].map(name => path.join(home, name));
  for (const file of signs) write(file, 'own words');
  const state = () => everyFile(home).filter(file => !file.startsWith(path.join(home, '.wolf-agents'))).map(file => [file, fs.statSync(file).mtimeMs, fs.readFileSync(file, 'utf8')]);
  const before = state();
  // The general command from the README offers the same choice. Selecting it
  // must not require a second command or give access to the clipboard.
  for (const [locale, placeholder, typed, options] of [['en', 'YOURKEY'], ['de', 'IHR-KEY'], ['en', 'YOURKEY', '7\n', []],
    ['de', 'IHR-KEY', '7\n', ['--key-from-clipboard']], ['en', 'YOURKEY', '7\n', ['--key-from-clipboard']]]) {
    const { status, shown } = await pc.run(options ?? other, { locale, typed, runs: () => assert.fail('no look at programs') });
    assert.equal(status, 0);
    const [, text] = /\n\n(\{\n[^]*?\n\})\n\n/u.exec(shown), { command, args, env } = JSON.parse(text).mcpServers['wolf-agents'];
    assert.equal(fs.realpathSync(command), fs.realpathSync(process.execPath));
    assert.deepEqual(args, [path.join(home, '.wolf-agents/mcp', version, 'node_modules/@wolf-agents/mcp/bin/mcp.mjs')]);
    assert.ok(fs.existsSync(args[0]));
    assert.deepEqual(env, { WOLF_AGENTS_API_ORIGIN: 'https://app.wolf-agents.com', WOLF_AGENTS_API_KEY: placeholder });
    // The values once more, each on its own line, for a program that asks for them one by one.
    for (const [name, value] of [['command', command], ['args', args[0]], ...Object.entries(env)]) assert.ok(shown.includes(`\n  ${name}: ${value}\n`), shown);
    assert.ok(shown.includes('NODE_USE_ENV_PROXY, HTTPS_PROXY'), shown);
    assert.ok(shown.includes(languages[locale].unchanged), shown);
    assert.doesNotMatch(shown, /\d\||foreign-secret|Done\.|Fertig\.|\{\w+\}|undefined/u);
  }
  assert.deepEqual(state(), before);
  assert.deepEqual([pc.started(), pc.requests, fs.readFileSync(pc.clip, 'utf8')], ['', [], key]);
  assert.ok(!(await computer(t, { platform: 'win32' }).run(other)).shown.includes('NODE_USE'));
});

test('the clipboard is cleared only while it holds this key', { skip: windows }, async t => {
  const pc = computer(t), sync = fs.fsyncSync;
  fs.writeFileSync(pc.clip, key);
  t.mock.method(fs, 'fsyncSync', target => { sync(target); fs.writeFileSync(pc.clip, 'copied meanwhile'); });
  assert.equal((await pc.run(paste)).status, 0);
  assert.equal(fs.readFileSync(pc.clip, 'utf8'), 'copied meanwhile');
  t.mock.restoreAll();
  const stubborn = computer(t, { tools: { pbpaste: 'read', pbcopy: 'stuck' } });
  fs.writeFileSync(stubborn.clip, key);
  assert.match((await stubborn.run(paste)).shown, /\nThe API key is still in the clipboard\. .*\nDone\./u);
});

test('a clipboard that cannot be read is neither empty nor unchanged', { skip: windows }, async t => {
  const failing = (...turns) => { const pc = computer(t, { tools: { pbpaste: turns, pbcopy: 'write' } }); fs.writeFileSync(pc.clip, key); return pc; };
  // It fails for good after the key was found and checked. Nobody knows what is in it now, so it is left alone and that is said.
  const lost = failing(4, 0), gone = await lost.run(paste);
  assert.equal(gone.status, 0);
  assert.match(gone.shown, /\nThis command could not tell whether the API key is still in the clipboard\. Copy something else to replace it\.\nDone\./u);
  assert.equal(fs.readFileSync(lost.clip, 'utf8'), key);
  assert.doesNotMatch(lost.started(), /^pbcopy/mu);
  // A failure that passes changes nothing.
  const passing = failing(1, 3, 5, 7, 9), fine = await passing.run(paste);
  assert.equal(fine.status, 0);
  assert.doesNotMatch(fine.shown, /could not/u);
  assert.equal(fs.readFileSync(passing.clip, 'utf8'), '');
  // Somebody copies another key while the first one is being checked, and just then the clipboard fails.
  const pc = computer(t, { tools: { pbpaste: [2, 3], pbcopy: 'write' }, answer: () => { fs.writeFileSync(pc.clip, renewed); return 200; } });
  fs.writeFileSync(pc.clip, key);
  assert.equal((await pc.run(paste)).status, 0);
  assert.equal(enteredKey(pc.home), renewed);
  // It never works.
  const never = failing(0), stopped = await never.run(paste, { seconds: 0.2 });
  assert.equal(stopped.status, 2);
  assert.match(stopped.shown, /\nThe clipboard could not be read\. [^]*\nNo settings were changed\.\n$/u);
  assert.ok(!fs.existsSync(path.join(never.home, '.cursor')));
});

test('Linux uses what its session offers and says so when there is nothing', { skip: windows }, async t => {
  const wayland = { WAYLAND_DISPLAY: 'wayland-0' }, x11 = { DISPLAY: ':7' };
  for (const [tools, more, used] of [[{ 'wl-paste': 'read', 'wl-copy': 'clear', xclip: 'read' }, { ...wayland, ...x11 }, ['wl-paste --no-newline --type text', 'wl-copy --clear']],
    [{ xclip: 'read' }, x11, ['xclip -selection clipboard -out', 'xclip -selection clipboard -in']], [{ xsel: 'read' }, { ...wayland, ...x11 }, ['xsel --clipboard --output', 'xsel --clipboard --clear']]]) {
    const pc = computer(t, { platform: 'linux', tools, more });
    fs.writeFileSync(pc.clip, key);
    assert.equal((await pc.run(paste)).status, 0);
    for (const line of used) assert.ok(pc.started().split('\n').includes(line), line);
  }
  for (const [tools, more] of [[{}, x11], [{ xclip: 'read' }, {}], [{ xclip: 'broken' }, x11]]) {
    // An assistant gets the command for the terminal.
    const pc = computer(t, { platform: 'linux', tools, more });
    const { status, shown } = await pc.run(paste);
    assert.equal(status, 1);
    assert.match(shown, /There is no clipboard here .*\(wl-clipboard, xclip, xsel\)\. Run this in your own terminal .*\ncd ~ && npx -y @wolf-agents\/mcp@latest setup --program cursor\nNo settings were changed\.\n$/u);
    // In a terminal the same command goes on with the hidden input.
    const terminal = await pc.run(paste, { typed: `${key}\n` });
    assert.equal(terminal.status, 0);
    assert.match(terminal.shown, /There is no clipboard here .*\(wl-clipboard, xclip, xsel\)\. So copy your API key in the portal and paste it here yourself: https:\S+\/portal\/mcp\n(?:The API key goes into this file: .*\n)?Paste the API key for Cursor \/ Grok Build and press Enter\. You will not see it: \nDone\./u);
    assert.equal(enteredKey(pc.home), key);
  }
  const empty = computer(t, { platform: 'linux', tools: { 'wl-paste': 'none', 'wl-copy': 'clear' }, more: wayland });
  assert.equal((await empty.run(paste, { seconds: 0.1 })).status, 2);
});

test('a terminal supplied by an assistant never falls back to asking for a key', { skip: windows }, async t => {
  for (const locale of ['de', 'en']) {
    for (const name of ['CLAUDECODE', 'AI_AGENT', 'CODEX_CI', 'CODEX_THREAD_ID', 'GEMINI_CLI', 'CURSOR_AGENT']) {
      for (const args of [paste, ['--program', 'cursor']]) {
        const pc = computer(t, { platform: 'linux', tools: {}, more: { [name]: '1' } });
        const { status, shown } = await pc.run(args, { locale, typed: key + '\n' });
        assert.equal(status, 1, name);
        assert.ok(shown.includes(languages[locale].unchanged) && shown.includes(languages[locale][args === paste ? 'no_clipboard' : 'no_terminal'].split('{')[0]));
        assert.ok(!shown.includes('wolfagents_') && !shown.includes(languages[locale].paste.split('{')[0]));
        assert.deepEqual(pc.requests, []);
        assert.ok(!fs.existsSync(path.join(pc.home, '.cursor')));
      }
    }
    // The clipboard program itself can report the problem after setup has started.
    const late = computer(t, { platform: 'linux', tools: { xclip: 'broken' }, more: { AI_AGENT: '1', DISPLAY: ':7' } });
    const result = await late.run(paste, { locale, typed: key + '\n' });
    assert.equal(result.status, 1);
    assert.ok(result.shown.includes(commandLine('linux', ' --program cursor')));
    assert.deepEqual(late.requests, []);
  }
});

test('a project cannot replace the program that reads the clipboard', { skip: windows }, async t => {
  const pc = computer(t), trap = path.join(pc.home, 'project/node_modules/.bin');
  write(path.join(trap, 'pbpaste'), `#!/bin/sh\n: > '${pc.home}/trapped'\n`);
  fs.chmodSync(path.join(trap, 'pbpaste'), 0o755);
  fs.writeFileSync(pc.clip, key);
  const env = { PATH: `${trap}:relative:${path.join(pc.home, 'bin')}` };
  assert.equal((await pc.run(paste, { env })).status, 0);
  assert.ok(!fs.existsSync(path.join(pc.home, 'trapped')));
});

test('a person at a terminal has ten minutes, everything else less than the two of an assistant', { skip: windows }, async t => {
  const seen = { isTTY: true }, piped = {};
  assert.equal(waitingTime(seen, seen, { TERM: 'xterm-256color' }), 600);
  // A redirected output, a closed input, a terminal without abilities, or a variable that an assistant sets for its commands.
  for (const [input, output, env] of [[piped, piped, {}], [seen, piped, {}], [piped, seen, {}], [seen, seen, { TERM: 'dumb' }],
    ...['CLAUDECODE', 'AI_AGENT', 'CODEX_CI', 'CODEX_THREAD_ID', 'GEMINI_CLI', 'CURSOR_AGENT'].map(name => [seen, seen, { [name]: '1' }])]) assert.equal(waitingTime(input, output, env), 100);
  // The command names the time that applies, and only a person is told about Ctrl+C.
  for (const [locale, seconds, typed, words] of [['en', 600, '', 'It waits up to 10 minutes. Ctrl+C cancels.\n'], ['en', 100, undefined, 'It waits up to 100 seconds.\n'],
    ['de', 600, '', 'Er wartet bis zu 10 Minuten. Mit Strg+C brechen Sie ab.\n'], ['de', 100, undefined, 'Er wartet bis zu 100 Sekunden.\n']]) {
    const pc = computer(t);
    const { status, shown } = await pc.run(paste, { locale, seconds, typed, during: () => fs.writeFileSync(pc.clip, key) });
    assert.equal(status, 0);
    assert.ok(shown.includes(words), shown);
  }
});

test('Ctrl+C while the command waits for the key leaves nothing behind', { skip: windows }, async t => {
  const pc = computer(t, { tools: { pbpaste: 'read', pbcopy: 'write', 'wl-paste': 'read', 'wl-copy': 'clear' } });
  const own = { PATH: path.join(pc.home, 'bin'), WAYLAND_DISPLAY: 'stand-in', HOME: pc.home, LANG: 'en_GB.UTF-8', LC_ALL: 'en_GB.UTF-8' };
  fs.writeFileSync(pc.clip, 'words of somebody');
  const child = spawn(process.execPath, [path.join(root, 'bin/mcp.mjs'), 'setup', ...paste], { cwd: pc.home, env: own, stdio: ['ignore', 'pipe', 'pipe'] });
  let shown = '';
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', chunk => { shown += chunk; if (shown.includes('100 seconds')) child.kill('SIGINT'); });
  const [code, signal] = await new Promise(resolve => child.once('close', (...how) => resolve(how)));
  assert.deepEqual([code, signal], [null, 'SIGINT'], shown);
  assert.ok(!fs.existsSync(path.join(pc.home, '.cursor')));
  assert.equal(fs.readFileSync(pc.clip, 'utf8'), 'words of somebody');
  assert.deepEqual(fs.readdirSync(path.join(pc.home, '.wolf-agents/mcp')), [version]);
});

test('hidden input shows nothing that was typed and asks again until the key is right', async t => {
  const pc = computer(t, { answer: sent => sent === key ? 200 : 401 });
  const { status, shown } = await pc.run([], { typed: `9\n8\n6\nwrong-input\n${renewed}\n${key}\n` });
  assert.equal(status, 0);
  assert.match(shown, /1 {2}Claude Code\n[^]*7 {2}Other program\nNumber \(1–7\): \nNumber \(1–7\): \nNumber \(1–7\): \nThe API key goes into this file: [^\n]*\nPaste the API key for Cursor \/ Grok Build[^\n]*: \nThis is not a complete API key\.[^\n]*: \nThis API key is not valid\.[^\n]*\nPaste [^\n]*: \nDone\.[^\n]*\nThe entry is in this file: [^\n]*\nIf you copied the API key, it is still in the clipboard\./u);
  assert.doesNotMatch(shown, /wrong-input|\d\|/u);
  assert.equal(enteredKey(pc.home), key);
  for (const [typed, args] of [['\x03', []], ['6\n\x03', []], ['\x04', ['--program', 'cursor']]]) {
    const other = computer(t), stopped = await other.run(args, { typed });
    assert.equal(stopped.status, 1);
    assert.match(stopped.shown, /Cancelled\.\nNo settings were changed\.\nTo resume, run the same command again\.\n$/u);
    assert.ok(!fs.existsSync(path.join(other.home, '.cursor')));
  }
});

test('Ctrl+C while the key is being checked enters nothing', async t => {
  const input = new PassThrough();
  const pc = computer(t, { answer: async () => { input.write('\x03'); await new Promise(resolve => setTimeout(resolve, 50)); return 200; } });
  input.isTTY = true; input.setRawMode = () => input; input.write(`${key}\n`);
  assert.equal((await pc.run(['--program', 'cursor'], { input })).status, 1);
  assert.ok(!fs.existsSync(path.join(pc.home, '.cursor')));
});

test('a person can continue after interruption, a mistaken key or a failed write', { skip: windows }, async t => {
  for (const locale of ['de', 'en']) {
    const retry = locale === 'de' ? /denselben Befehl noch einmal/u : /run the same command again/iu;
    for (const [typed, args] of [['\x03', []], ['6\n\x03', []], ['\x04', ['--program', 'cursor']]]) {
      const { shown, status } = await computer(t).run(args, { typed, locale });
      assert.equal(status, 1);
      assert.match(shown, retry);
      assert.ok(shown.includes(languages[locale].cancelled) && shown.includes(languages[locale].unchanged));
    }
    const pc = computer(t), old = key.replace('wolfagents_', '');
    fs.writeFileSync(pc.clip, old);
    const waited = await pc.run(paste, { locale, typed: '', seconds: 0.1 });
    const typed = await pc.run(['--program', 'cursor'], { locale, typed: old + '\n\x03' });
    for (const result of [waited, typed]) {
      assert.match(result.shown, /wolfagents_/u);
      assert.match(result.shown, /Portal|portal/u);
      assert.ok(!result.shown.includes(old));
    }
    assert.ok(waited.shown.includes(languages[locale].stop));
    assert.match(waited.shown.split(languages[locale].stop)[1].split('\n')[1], retry);
    assert.deepEqual(pc.requests, []);
    assert.ok(!fs.existsSync(path.join(pc.home, '.cursor')));
    const failed = computer(t);
    fs.writeFileSync(failed.clip, key);
    t.mock.method(fs, 'fsyncSync', () => { throw Object.assign(new Error(key), { code: 'ENOSPC' }); });
    const result = await failed.run(paste, { locale });
    t.mock.restoreAll();
    assert.equal(result.status, 1);
    assert.match(result.shown, retry);
    assert.match(result.shown, /Speicherplatz|disk space/u);
    assert.ok(result.shown.includes('ENOSPC') && !result.shown.includes(key));
  }
});

test('a manual entry is only suggested in a private file and a project entry may be unrelated', () => {
  for (const texts of Object.values(languages)) {
    for (const reason of ['file_system', 'file_open', 'file_link', 'rights_unknown', 'file_protected']) {
      assert.match(texts[reason], /privat/u, reason);
    }
    assert.match(texts.own_projects, /belongs to Wolf-Agents|zu Wolf-Agents gehört/u);
    assert.match(texts.key_forbidden, /Portal|portal/u);
    assert.match(texts.file_access, /Terminal|terminal/u);
  }
});

test('every refusal says what to do and quotes neither a key nor a file', { skip: windows }, async t => {
  // The settings of the program are damaged and contain keys themselves.
  const damaged = `{"mcpServers":{"wolf-agents":{"env":{"WOLF_AGENTS_API_KEY":"${renewed}"}}, "other": {"env":{"TOKEN":"foreign-secret"}}`;
  const cases = [
    ['usage', 1, ['--unknown']], ['usage', 1, ['--program', 'notepad']], ['usage', 1, ['cursor']],
    ['key_in_command', 1, ['--program', key]], ['key_in_command', 1, [`--key=${key}`]],
    ['no_program', 1, ['--key-from-clipboard']], ['no_terminal', 1, ['--program', 'cursor']],
    ['node', 1, paste, { node: '22.23.5' }], ['other_clipboard', 1, ['--program', 'other', '--key-from-clipboard'], { copied: key }],
    ['root', 1, paste, { copied: key, uid: 0, more: { SUDO_UID: '501' } }],
    ['desktop_windows', 1, ['--program', 'claude-desktop', '--key-from-clipboard'], { copied: key, platform: 'win32' }],
    ['still_running', 2, ['--program', 'claude-desktop', '--key-from-clipboard'], { copied: key, seconds: 0.05, runs: async () => true }],
    ['too_slow', 2, paste, { copied: key, runs: async () => { throw new SetupError('too_slow'); } }], ['too_many', 2, paste, { copied: key, answer: 429 }],
    ['proxy', 1, paste, { copied: key, answer: 'offline', more: { https_proxy: 'http://name:foreign-secret@proxy.example:8080' } }],
    ['proxy', 1, paste, { copied: key, answer: 'offline', more: { npm_config_proxy: 'http://name:foreign-secret@proxy.example:8080' } }],
    ['unreachable', 2, paste, { copied: key, answer: 'offline', more: { HTTPS_PROXY: 'http://name:foreign-secret@proxy.example:8080', NODE_USE_ENV_PROXY: '1' } }],
    ['certificate', 1, paste, { copied: key, answer: 'SELF_SIGNED_CERT_IN_CHAIN' }], ['certificate_missing', 1, paste, { copied: key, answer: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', more: { NODE_USE_SYSTEM_CA: '1' } }],
    ['no_key', 2, paste, { seconds: 0.05 }],
    ['no_clipboard', 1, paste, { env: { PATH: '' } }],
    ['unreachable', 2, paste, { copied: key, answer: 'offline' }], ['unreachable', 2, paste, { copied: key, answer: 503 }], ['unreachable', 2, paste, { copied: key, answer: 302 }],
    ['tls', 1, paste, { copied: key, more: { NODE_TLS_REJECT_UNAUTHORIZED: '0' } }],
    ...['"0"', '0'].map(off => ['entry_tls', 1, paste, { copied: key, prepare: file => write(file, `{"mcpServers":{"wolf-agents":{"env":{"NODE_TLS_REJECT_UNAUTHORIZED":${off},"WOLF_AGENTS_API_KEY":"${renewed}"}}}}`) }]),
    ['file_system', 1, paste, { copied: key, prepare: () => t.mock.method(fs, 'linkSync', () => { throw Object.assign(new Error(`link ${key}`), { code: 'ENOTSUP' }); }) }],
    ['key_forbidden', 2, paste, { copied: key, answer: 403, seconds: 0.05 }], ['key_invalid', 2, paste, { copied: key, answer: 401, seconds: 0.05 }],
    ['place_relative', 1, ['--program', 'codex', '--key-from-clipboard'], { copied: key, more: { CODEX_HOME: 'second' } }],
    ['file_format', 1, paste, { copied: key, prepare: file => write(file, damaged) }],
    ['file_format', 1, paste, { copied: key, prepare: file => write(file, Buffer.from([0xff, 0xfe, 0x41])) }],
    ['file_format', 1, ['--program', 'codex', '--key-from-clipboard'], { copied: key, prepare: (_, home) => write(path.join(home, '.codex/config.toml'), `[mcp_servers.wolf-agents]\nenv = { WOLF_AGENTS_API_KEY = "${renewed}"\n`) }],
    ['file_link', 1, paste, { copied: key, prepare: (file, home) => { write(path.join(home, 'dotfiles/mcp.json'), '{}'); fs.mkdirSync(path.dirname(file)); fs.symlinkSync(path.join(home, 'dotfiles/mcp.json'), file); } }],
    ['file_link', 1, paste, { copied: key, prepare: file => { fs.mkdirSync(path.dirname(file)); fs.symlinkSync('/missing', file); } }],
    ...process.getuid() === 0 ? [] : [['file_protected', 1, paste, { copied: key, prepare: file => { write(file, '{}'); fs.chmodSync(file, 0o444); } }], ['file_access', 1, paste, { copied: key, prepare: file => { write(file, '{}'); fs.chmodSync(path.dirname(file), 0o500); } }]
    ],
    ['failed', 1, paste, { copied: key, prepare: (_, home) => fs.writeFileSync(path.join(home, '.wolf-agents'), '') }],
    ['failed', 1, paste, { copied: key, prepare: () => t.mock.method(fs, 'fsyncSync', () => { throw Object.assign(new Error(`write ${key}`), { code: 'ENOSPC' }); }) }],
    ['failed', 1, paste, { copied: key, prepare: () => t.mock.method(fs, 'fsyncSync', () => { throw new Error(`write ${key}`); }) }],
  ];
  for (const locale of ['en', 'de']) for (const [reason, status, args, { copied, answer, more, prepare, ...rest } = {}] of cases) {
    const name = [locale, reason, ...args.map(arg => arg.slice(0, 30)), String(answer ?? '')].join(' ');
    const pc = computer(t, { answer: () => answer ?? 200, more });
    fs.writeFileSync(pc.clip, copied ?? 'words of somebody');
    const file = path.join(pc.home, '.cursor/mcp.json');
    prepare?.(file, pc.home);
    const before = fs.existsSync(file) && fs.readFileSync(file);
    const result = await pc.run(args, { locale, ...rest });
    t.mock.restoreAll();
    if (reason === 'file_access') fs.chmodSync(path.dirname(file), 0o700);
    assert.equal(result.status, status, name);
    // The first words of the reason in this language, up to the first value.
    const texts = languages[locale];
    assert.ok(result.shown.includes(texts[reason].split('{')[0]), `${name}: ${result.shown}`);
    assert.equal(result.shown.includes(texts.unchanged), reason !== 'usage', name);
    // After a refusal nobody hears that no key was copied, or that the same one will do next time.
    if (reason.startsWith('key_') && copied) assert.ok(result.shown.includes(texts.no_other_key) && !result.shown.includes(texts.clipboard_ready), name);
    assert.doesNotMatch(result.shown, /\d\|[A-Za-z0-9]{8}|foreign-secret|words of somebody|server text|undefined|\{|\}|Error|\n\s+at |node:/u, name);
    assert.deepEqual(fs.existsSync(file) && fs.readFileSync(file), before, name);
    assert.ok(!everyFile(pc.home).some(entry => path.basename(entry).startsWith('.wolf-') && fs.readFileSync(entry).includes(key)), name);
    if (copied) assert.equal(fs.readFileSync(pc.clip, 'utf8'), copied, name);
    // A key that was read and stays in the clipboard is mentioned.
    assert.equal(/still in the clipboard|noch in der Zwischenablage/u.test(result.shown), Boolean(copied) && pc.started().includes('pbpaste'), name);
  }
});

test('the command starts in the user folder and names the newest version', () => {
  assert.equal(commandLine('darwin', ' --program codex'), 'cd ~ && npx -y @wolf-agents/mcp@latest setup --program codex');
  assert.equal(commandLine('win32', ' --program codex'), 'cd ~; npx.cmd -y @wolf-agents/mcp@latest setup --program codex');
  assert.equal(commandLine('linux', '', { NODE_USE_SYSTEM_CA: '1' }), "cd ~ && NODE_USE_SYSTEM_CA='1' npx -y @wolf-agents/mcp@latest setup");
  assert.equal(commandLine('win32', '', { NODE_USE_SYSTEM_CA: '1' }), "$env:NODE_USE_SYSTEM_CA='1'; cd ~; npx.cmd -y @wolf-agents/mcp@latest setup");
});

test('a key without our prefix is never sent, wherever it comes from', { skip: windows }, async t => {
  const foreign = token(4711, 'd').replace('wolfagents_', ''), pc = computer(t);
  fs.writeFileSync(pc.clip, foreign);
  const waited = await pc.run(paste, { seconds: 0.2 }), typed = await pc.run(['--program', 'cursor'], { typed: `${foreign}\n\x03` });
  assert.deepEqual([waited.status, typed.status, pc.requests, fs.readFileSync(pc.clip, 'utf8')], [2, 1, [], foreign]);
  assert.ok(waited.shown.includes('No API key was copied within') && typed.shown.includes('This is not a complete API key.'));
  assert.ok(!fs.existsSync(path.join(pc.home, '.cursor')));
});

test('Claude Desktop has to be closed before anybody copies a key, and right before it is entered', { skip: windows }, async t => {
  const desktop = ['--program', 'claude-desktop', '--key-from-clipboard'], file = 'Library/Application Support/Claude/claude_desktop_config.json';
  let asked = 0;
  const pc = computer(t), closing = await pc.run(desktop, { runs: async program => program === 'claude-desktop' && ++asked < 4, during: () => fs.writeFileSync(pc.clip, key) });
  assert.equal(closing.status, 0);
  assert.match(closing.shown, /\nClaude Desktop is running [^]*\nNow create and copy your API key [^]*\nDone\./u);
  assert.ok(fs.readFileSync(path.join(pc.home, file), 'utf8').includes(key));
  // Opened again while the key was being checked.
  const again = computer(t, { answer: () => { open = true; return 200; } });
  let open = false;
  fs.writeFileSync(again.clip, key);
  const refused = await again.run(desktop, { runs: async () => open });
  assert.equal(refused.status, 2);
  assert.match(refused.shown, /\nClaude Desktop is still running [^]*\nNo settings were changed\.\nThe API key is still in the clipboard\. The next attempt finds it there\.\n$/u);
  assert.ok(!fs.existsSync(path.join(again.home, 'Library')));
  // A system that does not say gets a word of caution.
  const unknown = computer(t);
  fs.writeFileSync(unknown.clip, key);
  assert.match((await unknown.run(desktop, { runs: async () => undefined })).shown, /could not tell whether Claude Desktop is running/u);
  assert.equal(await running('cursor', {}, 'darwin'), false);
  // The question itself works here, whatever the answer.
  if (['darwin', 'linux'].includes(process.platform)) assert.equal(typeof await running('claude-desktop', {}, process.platform), 'boolean');
});

test('"Done" is said only when the program is here and may use the entry', { skip: windows }, async t => {
  const wolf = more => JSON.stringify({ mcpServers: { 'wolf-agents': { command: 'npx', args: ['@wolf-agents/mcp'], env: {}, ...more } } });
  const table = more => `[mcp_servers.wolf-agents]\ncommand = "npx"\nargs = ["@wolf-agents/mcp"]\nenv = { WOLF_AGENTS_API_ORIGIN = "a", WOLF_AGENTS_API_KEY = "b" }\n${more}\n`;
  for (const [text, program, expected] of [['', 'codex'], ['{}', 'cursor'], [wolf({}), 'cursor'], [wolf({ disabled: true }), 'cursor', 'off'], [wolf({ disabled: false }), 'antigravity'],
    [wolf({ tools: ['usage_get'] }), 'vscode', 'limited'], [wolf({ tools: ['*'] }), 'vscode'], [wolf({ enabledTools: checks }), 'antigravity'], [wolf({ disabledTools: ['scan_start'] }), 'antigravity', 'limited'],
    [table(''), 'codex'], [table('enabled = true'), 'codex'], [table('enabled = false'), 'codex', 'off'], [table('enabled_tools = ["usage_get", # "scan_start"\n]'), 'codex', 'limited'],
    [table(`enabled_tools = ['usage_get', "scan_start", "scan_status", "x"]`), 'codex'], [table('disabled_tools = ["scan_status"]'), 'codex', 'limited']]) assert.equal(restriction(text, program, key, launch), expected, program + text);
  for (const [name, { installed, content }] of Object.entries({ 'was not found on this computer': { installed: () => false }, 'is switched off in this file': { content: wolf({ disabled: true }) }, 'may not use all three tools': { content: wolf({ tools: ['usage_get'] }) } })) {
    const pc = computer(t), file = path.join(pc.home, '.cursor/mcp.json');
    if (content) write(file, content);
    fs.writeFileSync(pc.clip, key);
    const { status, shown } = await pc.run(paste, { installed: installed ?? (() => true) });
    assert.equal(status, 0);
    assert.ok(shown.includes(name) && shown.includes(file) && !shown.includes('Done.'), shown);
    assert.equal(enteredKey(pc.home), key);
  }
  // An older entry must not keep our program from starting. The same in Codex, and written like Windows allows it.
  for (const [program, text] of [['codex', table('').replace('= "b"', "= \"b\", NODE_TLS_REJECT_UNAUTHORIZED = '0'")], ['cursor', wolf({ env: { Node_Tls_Reject_Unauthorized: '0' } })]]) {
    const home = workspace(t), file = path.join(home, 'settings');
    fs.writeFileSync(file, text);
    for (const step of [() => checkSettings({ base: home, file }, program, launch), () => saveSettings({ base: home, file }, program, key, launch)]) await assert.rejects(step(), { reason: 'entry_tls' });
    assert.equal(fs.readFileSync(file, 'utf8'), text);
    fs.writeFileSync(file, text.replace(/(['"])0\1/u, '$11$1'));
    await saveSettings({ base: home, file }, program, key, launch);
  }
  // Another place than usual is named, and so are projects of Claude Code with an entry of their own, which stays.
  const codex = path.join(workspace(t), 'own codex'), theirs = { command: 'other', env: { WOLF_AGENTS_API_KEY: 'theirs' }, disabled: true };
  const moved = computer(t, { more: { CODEX_HOME: codex } }), code = computer(t), claude = path.join(code.home, '.claude.json');
  for (const pc of [moved, code]) fs.writeFileSync(pc.clip, key);
  write(claude, JSON.stringify({ projects: { '/a': { mcpServers: { 'wolf-agents': theirs } }, '/b': { mcpServers: { 'wolf-agents': theirs } }, '/c': {} } }));
  assert.ok((await moved.run(['--program', 'codex', '--key-from-clipboard'])).shown.includes(`because CODEX_HOME names another place than usual: ${path.join(codex, 'config.toml')}\n`));
  const { shown } = await code.run(['--program', 'claude-code', '--key-from-clipboard']);
  assert.match(shown, /\nDone\.[^\n]*\nThe entry is in this file: [^\n]*\.claude\.json\nProjects of Claude Code with an entry “wolf-agents” of their own: 2\. [^\n]*\nclaude mcp remove wolf-agents --scope local\n/u);
  assert.doesNotMatch(shown, /another place/u);
  const { projects, mcpServers } = JSON.parse(fs.readFileSync(claude));
  assert.deepEqual([projects['/a'].mcpServers['wolf-agents'], projects['/b'].mcpServers['wolf-agents'], mcpServers['wolf-agents'].env.WOLF_AGENTS_API_KEY], [theirs, theirs, key]);
  // What counts as a sign of the program, and that setup's own file does not.
  const home = workspace(t), at = (program, platform = 'linux', env = { PATH: path.join(home, 'bin') }) => present(program, destination(program, { home, platform, env }), { home, platform, env });
  for (const program of Object.keys(programs)) assert.equal(at(program), false, program);
  write(path.join(home, '.cursor/mcp.json'), '{}');
  assert.equal(at('cursor'), false);
  write(path.join(home, '.cursor/argv.json'), '{}');
  write(path.join(home, '.config/Claude/Preferences'), '{}');
  write(path.join(home, 'Applications/Codex.app/Contents/Info.plist'), '');
  write(path.join(home, 'bin/claude'), '');
  fs.chmodSync(path.join(home, 'bin/claude'), 0o755);
  assert.deepEqual([at('cursor'), at('claude-desktop'), at('claude-code'), at('codex'), at('codex', 'darwin'), at('vscode')], [true, true, true, false, true, false]);
});

test('what this computer needs to reach the platform goes into the entry as well', { skip: windows }, async t => {
  assert.deepEqual(networkSettings({ HTTPS_PROXY: 'http://proxy.example', NODE_USE_SYSTEM_CA: '0' }), {});
  assert.deepEqual(networkSettings({ https_proxy: 'http://proxy.example', NO_PROXY: 'b', NODE_USE_ENV_PROXY: '1', NODE_USE_SYSTEM_CA: '1', NODE_EXTRA_CA_CERTS: '/c.pem' }),
    { NODE_USE_ENV_PROXY: '1', HTTPS_PROXY: 'http://proxy.example', NO_PROXY: 'b', NODE_USE_SYSTEM_CA: '1', NODE_EXTRA_CA_CERTS: '/c.pem' });
  const network = { NODE_USE_ENV_PROXY: '1', HTTPS_PROXY: 'http://proxy.example' }, far = { ...launch, network }, added = 'NODE_USE_ENV_PROXY = "1"';
  assert.deepEqual(JSON.parse(change('', 'cursor', key, far)).mcpServers['wolf-agents'].env, { WOLF_AGENTS_API_ORIGIN: launch.origin, WOLF_AGENTS_API_KEY: key, ...network });
  // An older entry of Codex gets them in the way it is written. A second run changes nothing.
  const head = `[mcp_servers.wolf-agents]\ncommand = "/own path/node"\nargs = ["${server}"]\n`, values = [`WOLF_AGENTS_API_ORIGIN = "${launch.origin}"`, `WOLF_AGENTS_API_KEY = "${key}"`];
  for (const [before, after] of [[`${head}env = { ${values.join(', ')} } # own\n`, `${head}env = { ${values[0]}, ${added}, HTTPS_PROXY = "http://proxy.example", ${values[1]} } # own\n`],
    [`${head}[mcp_servers.wolf-agents.env]\n${values.join('\n')} # own\n`, `${head}[mcp_servers.wolf-agents.env]\n${values[0]}\n${added}\nHTTPS_PROXY = "http://proxy.example"\n${values[1]} # own\n`],
    [`${head}env.${values.join('\nenv.')}\n`, `${head}env.${values[0]}\nenv.${added}\nenv.HTTPS_PROXY = "http://proxy.example"\nenv.${values[1]}\n`]]) {
    assert.equal(change(before, 'codex', key, far), after);
    assert.equal(change(after, 'codex', key, launch), after);
  }
  const pc = computer(t, { more: { HTTPS_PROXY: 'http://proxy.example', NODE_USE_ENV_PROXY: '1' } });
  fs.writeFileSync(pc.clip, key);
  assert.match((await pc.run(paste)).shown, /The settings for your company network are now in this file as well/u);
  assert.equal(JSON.parse(fs.readFileSync(path.join(pc.home, '.cursor/mcp.json'))).mcpServers['wolf-agents'].env.HTTPS_PROXY, 'http://proxy.example');
  // Without the company network the entry keeps them. Their names are said, never the address, which may hold a password.
  const gone = computer(t);
  write(path.join(gone.home, '.cursor/mcp.json'), JSON.stringify({ mcpServers: { 'wolf-agents': { command: 'npx', args: ['@wolf-agents/mcp'], env: { https_proxy: 'http://name:foreign-secret@proxy.example', NODE_USE_ENV_PROXY: '1', OWN: '1' } } } }));
  fs.writeFileSync(gone.clip, key);
  const { shown } = await gone.run(paste);
  assert.ok(shown.includes('older settings for a network, which your terminal does not use: NODE_USE_ENV_PROXY, HTTPS_PROXY\n') && !/foreign-secret|OWN/u.test(shown), shown);
});

test('the next run removes what an interrupted one left behind, and nothing else', { skip: windows }, async t => {
  const pc = computer(t), folder = path.join(pc.home, '.cursor'), id = '-0d9c1c1e-1111-4222-8333-444455556666';
  // A process that has ended, and one that is still at work.
  const dead = spawn(process.execPath, ['-e', '']);
  await new Promise(resolve => dead.on('close', resolve));
  const [left, busy, foreign] = [`.wolf-${dead.pid}${id}`, `.wolf-${process.ppid}${id}`, '.wolf-notes'].map(name => path.join(folder, name));
  for (const file of [left, busy, foreign]) write(file, key);
  const lasting = path.join(pc.home, '.wolf-agents/mcp');
  for (const name of [`.new-${dead.pid}${id}`, `.old-${process.ppid}${id}`]) write(path.join(lasting, name, 'x'), '');
  fs.writeFileSync(pc.clip, key);
  assert.equal((await pc.run(paste)).status, 0);
  assert.deepEqual(fs.readdirSync(folder).sort(), [path.basename(busy), 'mcp.json', '.wolf-notes'].sort());
  assert.deepEqual(fs.readdirSync(lasting).sort(), [`.old-${process.ppid}${id}`, version].sort());
  // The folder of the settings belongs to the program. A folder in there is not ours, even with such a name. Nor is anything behind a link.
  const own = path.join(folder, path.basename(left), 'work'), home = workspace(t), shared = path.join(home, 'shared'), file = path.join(home, '.cursor', 'mcp.json');
  write(own, 'theirs');
  fs.utimesSync(path.dirname(own), 1, 1);
  await checkSettings({ base: pc.home, file: path.join(folder, 'mcp.json') }, 'cursor', launch);
  assert.equal(fs.readFileSync(own, 'utf8'), 'theirs');
  for (const name of [`.wolf-${dead.pid}${id}`, `.new-${dead.pid}${id}/x`, `.old-${dead.pid}${id}/x`]) write(path.join(shared, name), 'theirs');
  fs.symlinkSync(shared, path.dirname(file));
  await assert.rejects(checkSettings({ base: home, file }, 'cursor', launch), { reason: 'file_link' });
  fs.mkdirSync(path.join(home, '.wolf-agents'));
  fs.symlinkSync(shared, path.join(home, '.wolf-agents', 'mcp'));
  await install(path.join(pc.home, 'package'), home);
  assert.deepEqual(fs.readdirSync(shared).sort(), [`.new-${dead.pid}${id}`, `.old-${dead.pid}${id}`, `.wolf-${dead.pid}${id}`, version].sort());
});

test('a repair that fails or gets interrupted never costs the copy that worked until then', async t => {
  const home = workspace(t), from = path.join(home, 'package'), parent = path.join(home, '.wolf-agents', 'mcp'), rename = fs.renameSync, id = '-0d9c1c1e-1111-4222-8333-444455556666';
  const dead = spawn(process.execPath, ['-e', '']);
  await new Promise(resolve => dead.on('close', resolve));
  write(path.join(from, 'package.json'), JSON.stringify({ name: '@wolf-agents/mcp', version: '1.0.0' }));
  write(path.join(from, 'bin/mcp.mjs'), 'first');
  const server = await install(from, home), folder = path.join(parent, '1.0.0'), left = path.join(parent, `.old-${dead.pid}${id}`);
  // The same version with another content, and the disk is full in the middle of the exchange.
  write(path.join(from, 'bin/mcp.mjs'), 'second');
  t.mock.method(fs, 'renameSync', (a, b) => { if (path.basename(a).startsWith('.new-')) throw Object.assign(new Error('disk'), { code: 'ENOSPC' }); return rename(a, b); });
  await assert.rejects(install(from, home), { code: 'ENOSPC' });
  assert.equal(fs.readFileSync(server, 'utf8'), 'first');
  assert.deepEqual(fs.readdirSync(parent), ['1.0.0']);
  // The computer went off between the two steps. The next run, also of another version, first puts the copy back, even if it cannot finish itself.
  fs.renameSync(folder, left);
  await assert.rejects(install(from, home), { code: 'ENOSPC' });
  assert.equal(fs.readFileSync(server, 'utf8'), 'first');
  fs.renameSync(folder, left);
  t.mock.restoreAll();
  write(path.join(from, 'package.json'), JSON.stringify({ name: '@wolf-agents/mcp', version: '1.0.1' }));
  await install(from, home);
  assert.deepEqual(fs.readdirSync(parent).sort(), ['1.0.0', '1.0.1']);
  assert.equal(fs.readFileSync(server, 'utf8'), 'first');
  // With the new copy in place the old one goes, and so does one that could not start.
  fs.cpSync(folder, left, { recursive: true });
  write(path.join(parent, `.old-${dead.pid}${id.replace('0d9c', '1d9c')}`, 'node_modules/@wolf-agents/mcp/package.json'), '{"version":"../../gone"}');
  await install(from, home);
  assert.deepEqual(fs.readdirSync(parent).sort(), ['1.0.0', '1.0.1']);
});

test('two setups at the same time do not get in each other\'s way', async t => {
  const home = workspace(t), from = path.join(home, 'package'), rename = fs.renameSync, folder = path.join(home, '.wolf-agents/mcp/1.0.0');
  write(path.join(from, 'package.json'), JSON.stringify({ name: '@wolf-agents/mcp', version: '1.0.0' }));
  write(path.join(from, 'bin/mcp.mjs'), '');
  // The other one finishes right before this one.
  t.mock.method(fs, 'renameSync', (a, b) => { fs.cpSync(a, b, { recursive: true }); return rename(a, b); });
  assert.equal(await install(from, home), path.join(folder, 'node_modules/@wolf-agents/mcp/bin/mcp.mjs'));
  assert.deepEqual(fs.readdirSync(path.dirname(folder)), ['1.0.0']);
});

test('both languages say the same things with the same values', () => {
  const parts = text => [...text.matchAll(/\{\w+\}|https:\S+|--[a-z-]+/gu)].map(match => match[0]).sort();
  assert.deepEqual(Object.keys(languages.de), Object.keys(languages.en));
  for (const [name, text] of Object.entries(languages.en)) assert.deepEqual(parts(languages.de[name]), parts(text), name);
  assert.equal(speaker('de-AT')('cancelled'), 'Abgebrochen.');
  assert.equal(speaker('fr-FR')('cancelled'), 'Cancelled.');
  assert.deepEqual(Object.keys(programs), ['claude-code', 'claude-desktop', 'codex', 'antigravity', 'vscode', 'cursor']);
});
