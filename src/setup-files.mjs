// Everything that setup writes: a lasting copy of this program and the one
// entry in the settings of the chosen program.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { plan } from './setup-format.mjs';
import { configuration } from './config.mjs';
import { run, system32 } from './clipboard.mjs';

/** A reason that the user can act on. It never carries file contents. */
export class SetupError extends Error {
  constructor(reason, values = {}) { super(reason); Object.assign(this, { reason, values }); }
}

const files = {
  'claude-code': '.claude.json', codex: '.codex/config.toml', antigravity: '.gemini/config/mcp_config.json',
  vscode: '.copilot/mcp-config.json', cursor: '.cursor/mcp.json',
};

/** The variable with which somebody names another folder for the settings of a program, for example for a second account. */
export const placeNames = { 'claude-code': 'CLAUDE_CONFIG_DIR', codex: 'CODEX_HOME', vscode: 'COPILOT_HOME' };

/** The personal settings file of a program, as its vendor documents it, and the
 * folder that the system or the user chose for it. That folder may be reached
 * through a link, such as /home or a network drive. The way below it may not. */
export function destination(program, { home, platform, env }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const at = (base, ...names) => ({ base, file: paths.join(base, ...names) });
  const own = env[placeNames[program]];
  // Which folder such a path means depends on where the program starts. The usual file would then be the one of another account.
  if (own && !paths.isAbsolute(own)) throw new SetupError('place_relative', { variable: placeNames[program] });
  if (own) return at(own, path.posix.basename(files[program]));
  if (program !== 'claude-desktop') return at(home, files[program]);
  // On Windows its folder depends on how it was installed, so setup refuses it there.
  return at(home, platform === 'darwin' ? 'Library/Application Support' : '.config', 'Claude', 'claude_desktop_config.json');
}

/** The path under which this Node.js stays reachable. The path of the running
 * program often names one exact version, for example in Homebrew, and is gone
 * after the next update. The search path knows the lasting one. */
export function lastingNode(env, node = process.execPath) {
  const real = fs.realpathSync(node);
  // nvm and fnm keep each version in a folder of its own. A link to it may lead to another version tomorrow.
  if (/[\\/]\.?(?:nvm|fnm)[\\/]/iu.test(real)) return real;
  // fnm makes one folder per terminal window and removes it later. A snap keeps its lasting name beside the search path.
  const folders = (env.PATH ?? '').split(path.delimiter)
    .filter(folder => path.isAbsolute(folder) && !/(?:^|[\\/])(?:node_modules|fnm_multishells)(?:[\\/]|$)/u.test(folder));
  for (const candidate of [...folders.map(folder => path.join(folder, path.basename(node))), real.replace(/^(\/snap\/[^/]+)\/\d+\//u, '$1/current/')]) {
    try { if (fs.realpathSync(candidate) === real) return candidate; } catch { /* not in this folder */ }
  }
  return node;
}

// Windows refuses for a moment while a virus scanner or a program has the file open.
async function patiently(action) {
  for (let attempt = 0; ; attempt++) {
    try { return action(); } catch (error) {
      if (process.platform !== 'win32' || attempt === 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
      await pause(100);
    }
  }
}

/** Work in progress carries the number of its process, so that the next run can tell what an interrupted one left behind. */
const draftName = kind => `.${kind}-${process.pid}-${randomUUID()}`;
const ownName = /^\.(wolf|new|old)-(\d+)-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u;
const namesIn = folder => { try { return fs.readdirSync(folder); } catch { return []; } };
/** What an interrupted setup left in a folder: files beside the settings, folders beside the copies of this package.
 * The folder of the settings belongs to the program, so a folder in there is never ours, whatever its name. */
function leftovers(folder, kind) {
  return namesIn(folder).flatMap(name => {
    const [, found, id] = ownName.exec(name) ?? [], rest = path.join(folder, name);
    if (found !== kind) return [];
    try {
      const info = fs.lstatSync(rest);
      if (process.getuid && info.uid !== process.getuid() || !(kind === 'wolf' ? info.isFile() : info.isDirectory())) return [];
      let working = true;
      try { process.kill(Number(id), 0); } catch (error) { working = error.code !== 'ESRCH'; }
      // After a day the number belongs to somebody else.
      return !working || Date.now() - info.mtimeMs > 86_400_000 ? [rest] : [];
    } catch { return []; }
  });
}
/** Windows may refuse for a while. What stays is removed by the next run. Answers whether it is gone. */
const discard = (rest, recursive = false) => patiently(() => fs.rmSync(rest, { recursive, force: true })).then(() => true, () => false);
/** The same for copies of the settings. Those that stay hold a key, so they have to be named. */
async function discardAll(copies) {
  const left = [];
  for (const copy of copies) if (!await discard(copy)) left.push(copy);
  return left;
}

/** The first link on the way from a folder to something below it. What lies behind one may be shared or belong to somebody else. */
function linkOn({ base, file }) {
  let at = base;
  for (const name of path.relative(base, file).split(path.sep)) {
    at = path.join(at, name);
    const info = fs.lstatSync(at, { throwIfNoEntry: false });
    if (!info) return undefined;
    if (info.isSymbolicLink()) return at;
  }
}

function contents(folder) {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true })
    .map(entry => ({ entry, name: path.relative(folder, path.join(entry.parentPath, entry.name)) }))
    .filter(({ name }) => name.split(path.sep)[0] !== 'node_modules')
    .filter(({ entry }) => {
      if (!entry.isFile() && !entry.isDirectory()) throw new Error('unexpected_file_type');
      return entry.isFile();
    }).map(({ name }) => name).sort();
}

/** This package and what it loads, each with its place below the new folder. */
function packages(root) {
  const placed = new Map();
  const manifest = folder => JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
  // Both searches follow the rule of Node.js: the nearest node_modules folder wins.
  const source = (folder, name) => {
    for (let at = folder; ; at = path.dirname(at)) {
      const found = path.join(at, 'node_modules', name);
      if (fs.existsSync(path.join(found, 'package.json'))) return fs.realpathSync(found);
      if (at === path.dirname(at)) throw new Error('dependency_missing');
    }
  };
  const visible = (place, name) => {
    for (let at = place; ; at = at.slice(0, at.lastIndexOf('node_modules/')).replace(/\/$/u, '')) {
      const found = (at ? at + '/' : '') + 'node_modules/' + name;
      if (placed.has(found)) return placed.get(found);
      if (!at) return undefined;
    }
  };
  placed.set('node_modules/' + manifest(root).name, root);
  // The map grows while it is read. A second version of a package goes below the one that needs it.
  for (const [place, folder] of placed) {
    for (const name of Object.keys(manifest(folder).dependencies ?? {})) {
      const wanted = source(folder, name), seen = visible(place, name);
      if (seen !== wanted) placed.set((seen ? place + '/' : '') + 'node_modules/' + name, wanted);
    }
  }
  return placed;
}

/** npx keeps a program only in a cache that may be emptied at any time. So the
 * same files, already checked by npm, get a folder of their own per version:
 * ~/.wolf-agents/mcp/<version>. An entry keeps working until it is renewed. */
export async function install(root, home) {
  root = fs.realpathSync(root);
  const { name, version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const parent = path.join(home, '.wolf-agents', 'mcp'), folder = path.join(parent, version);
  const server = path.join(folder, 'node_modules', name, 'bin', 'mcp.mjs');
  // Setup may run from this very folder, for example to renew the key.
  if (fs.existsSync(server) && fs.realpathSync(server) === path.join(root, 'bin', 'mcp.mjs')) return server;
  const wanted = [...packages(root)].flatMap(([place, from]) => contents(from).map(file => [path.join(place, file), path.join(from, file)]));
  const complete = at => {
    try {
      return fs.readdirSync(at, { recursive: true, withFileTypes: true }).filter(entry => !entry.isDirectory()).length === wanted.length
        && wanted.every(([to, from]) => fs.readFileSync(path.join(at, to)).equals(fs.readFileSync(from)));
    } catch { return false; }
  };
  // Behind a link, the folder may be one that others use as well. The copy works there, but nothing gets tidied up.
  if (!linkOn({ base: home, file: parent })) {
    // An interrupted repair has moved a copy away that worked until then. It goes back before anything is removed.
    for (const rest of leftovers(parent, 'old')) {
      const own = path.join(rest, 'node_modules', name);
      let place;
      try { place = fs.existsSync(path.join(own, 'bin', 'mcp.mjs')) && /^\d+\.\d+\.\d+[\w.+-]*$/u.exec(JSON.parse(fs.readFileSync(path.join(own, 'package.json'), 'utf8')).version)?.[0]; } catch { /* It cannot start. */ }
      if (place && !fs.existsSync(path.join(parent, place))) await patiently(() => fs.renameSync(rest, path.join(parent, place))).catch(() => {});
      else await discard(rest, true);
    }
    for (const rest of leftovers(parent, 'new')) await discard(rest, true);
  }
  if (complete(folder)) return server;
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
  const draft = path.join(parent, draftName('new')), old = path.join(parent, draftName('old'));
  try {
    for (const [to, from] of wanted) {
      fs.mkdirSync(path.dirname(path.join(draft, to)), { recursive: true, mode: 0o700 });
      fs.copyFileSync(from, path.join(draft, to), fs.constants.COPYFILE_EXCL);
    }
    if (!complete(draft)) throw new Error('copy_incomplete');
    // A different copy makes room. Another setup that finished meanwhile left a complete one.
    try {
      if (fs.existsSync(folder) && !complete(folder)) await patiently(() => fs.renameSync(folder, old));
      if (!fs.existsSync(folder)) await patiently(() => fs.renameSync(draft, folder));
    } catch (error) { if (!complete(folder)) throw error; }
  } finally {
    // The copy that worked until now goes only when the new one is in its place. Otherwise it goes back.
    if (fs.existsSync(old) && !fs.existsSync(folder)) await patiently(() => fs.renameSync(old, folder)).catch(() => {});
    if (fs.existsSync(folder)) await discard(old, true);
    await discard(draft, true);
  }
  return server;
}

/** The settings as they are, or null. Settings are often linked into a folder that is shared or published, the file itself
 * or a folder on the way to it. The key must not get there. */
function read(target) {
  const { file } = target, link = linkOn(target);
  if (link) throw new SetupError('file_link', { file: link });
  for (let turn = 0; ; turn++) {
    const info = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!info) return null;
    if (!info.isFile()) throw new SetupError('file_link', { file });
    if (info.nlink < 2) break;
    // While a setup exchanges the file, it has a second name beside it, see saveSettings(). That one may come and go here.
    const ours = namesIn(path.dirname(file)).filter(name => ownName.test(name)).map(name => fs.lstatSync(path.join(path.dirname(file), name), { throwIfNoEntry: false }));
    if (info.nlink - 1 === ours.filter(other => other?.ino === info.ino && other.dev === info.dev).length) break;
    if (turn === 2) throw new SetupError('file_link', { file });
  }
  // A new file would take the place of a protected one without asking.
  try { fs.accessSync(file, fs.constants.W_OK); } catch { throw new SetupError('file_protected', { file }); }
  return fs.readFileSync(file);
}

// Behind the permissions there may be a list of what is recorded and which programs are kept out. It allows nobody anything.
const descriptorForm = /^(?:O:(?:S-[\d-]+|[A-Z]{2}))?(?:G:(?:S-[\d-]+|[A-Z]{2}))?D:(?:P|AR|AI)*((?:\([^()]*\))+)(?:S:(?:P|AR|AI)*(?:NO_ACCESS_CONTROL|(?:\([^()]*\))*))?$/u;
const entryForm = /\((A|D);[A-Z]*;((?:[A-Z]{2})+|0x[\da-f]+);;;(S-[\d-]+|[A-Z]{2})\)/gu;
// The system, the administrators and the placeholders for the owner, who is this user: the file is new.
const trusted = ['SY', 'S-1-5-18', 'BA', 'S-1-5-32-544', 'OW', 'S-1-3-4', 'CO', 'S-1-3-0'];

/** Whether anybody besides this user, the system and the administrators can
 * read a file on Windows. Takes its security descriptor, whose names are the
 * same in every language, and the identifier of the user. Names who is allowed,
 * so that an unknown group or program counts as somebody else. undefined when
 * the answer is not certain. */
export function othersCanRead(descriptor, user) {
  if (!/^S-1-[\d-]+$/u.test(user)) return undefined;
  // Without a list everybody has every right.
  if (/D:P?NO_ACCESS_CONTROL$/u.test(descriptor)) return true;
  const list = descriptorForm.exec(descriptor)?.[1];
  const entries = [...(list ?? '').matchAll(entryForm)];
  if (!list || entries.map(([entry]) => entry).join('') !== list) return undefined;
  // The first account of a computer is written LA instead of its identifier.
  const own = [...trusted, user, ...user.endsWith('-500') ? ['LA'] : []];
  // Read, change the rights, take over, everything. CC is another name for the right to read. The rest shows no content.
  const reads = rights => rights.startsWith('0x') ? (Number(rights) & 0x920c0001) !== 0 : !/^(?:FX|GX|RC)+$/u.test(rights);
  return entries.some(([, kind, rights, who]) => kind === 'A' && !own.includes(who) && reads(rights));
}

/** Asks Windows who can read this file, with two small programs of its own that
 * answer at once. They only read: a command that changed rights could lock
 * somebody out. icacls writes its answer to a file and nowhere else. Any failure
 * is no answer, and a late answer is not taken for a refusal. */
export async function settingsRights(file, env, ask = run) {
  const answer = path.join(path.dirname(file), draftName('wolf'));
  try {
    const [user, saved] = await Promise.all([[system32(env, 'whoami.exe'), '/user', '/fo', 'csv', '/nh'], [system32(env, 'icacls.exe'), file, '/save', answer, '/q']].map(call => ask(call, env, true, 60_000)));
    if (user.late || saved.late) throw new SetupError('too_slow');
    if (!user.ok || !saved.ok) return undefined;
    // The name of the file and its descriptor, a line each.
    const [, name, descriptor] = /^\uFEFF?([^\r\n]+)\r?\n([^\r\n]+)\s*$/u.exec(fs.existsSync(answer) ? fs.readFileSync(answer, 'utf16le') : '') ?? [];
    return name === path.basename(file) ? othersCanRead(descriptor.trim(), /"(S-1-[\d-]+)"\s*$/u.exec(user.text)?.[1] ?? '') : undefined;
  } finally { fs.rmSync(answer, { force: true }); }
}

// Windows knows no 0600. There a file inherits the rights of the user's folder, by default the user, the system and
// administrators, which is what 0600 means elsewhere.
const inheritedRights = process.platform === 'win32' ? settingsRights : undefined;

/** An empty file beside the settings that nobody else can read. Every one is asked about again, because the folder may
 * have changed since the last. Without a clear answer no key gets into the file. */
async function emptyDraft({ file }, env, rights) {
  const draft = path.join(path.dirname(file), draftName('wolf')), handle = fs.openSync(draft, 'wx', 0o600);
  try {
    fs.fchmodSync(handle, 0o600);
    const open = rights ? await rights(draft, env) : false;
    if (open !== false) throw new SetupError(open ? 'file_open' : 'rights_unknown', { file });
    return { draft, handle };
  } catch (error) {
    fs.closeSync(handle);
    fs.rmSync(draft, { force: true });
    throw error;
  }
}

/** Makes the folder of the settings. The answer takes back what was not there before, as long as it is empty.
 * One by one, because on Windows Node.js names a new folder in another way than this program does. */
async function makeFolder(folder) {
  const made = [], missing = [];
  for (let at = folder; !fs.existsSync(at) && at !== path.dirname(at); at = path.dirname(at)) missing.unshift(at);
  const release = async () => {
    for (const at of made.splice(0).reverse()) {
      try { await patiently(() => fs.rmdirSync(at)); } catch { break; }
    }
  };
  for (const at of missing) {
    // Another program may have made it a moment ago. Then it is not ours.
    try { fs.mkdirSync(at, { mode: 0o700 }); made.push(at); } catch (error) { if (error.code !== 'EEXIST') { await release(); throw error; } }
  }
  return release;
}

/** What the new file will be. Everything that could be wrong with it is found here, before anything changes. */
function prepare(before, file, program, key, launch) {
  let settings;
  try { settings = plan(before ? new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(before) : '', program, key, launch); }
  catch (error) { throw new SetupError(error.foreign ? 'entry_foreign' : 'file_format', { file }); }
  // An older entry keeps its other variables. With this one our program would refuse to start.
  try { configuration(settings.env); } catch (error) { throw new SetupError(error.code === 'configuration_tls_verification_required' ? 'entry_tls' : 'file_format', { file }); }
  return settings;
}

/** A second name for a file, for the moment of the exchange. Some drives know none, for example those of cameras and
 * USB sticks. Most of them keep no access rights either, so the key would not be safe there. */
async function secondName(from, to) {
  try { await patiently(() => fs.linkSync(from, to)); } catch (error) {
    if (!['ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EINVAL', 'EISDIR', 'EMLINK', ...process.platform === 'win32' ? [] : ['EPERM']].includes(error.code)) throw error;
    throw new SetupError('file_system');
  }
}

/** The API key that the program has at this moment. */
export const heldKey = (target, program, launch) => prepare(read(target), target.file, program, 'placeholder', launch).held;

/** Reports what cannot work before anybody copies a key: an unusable file, a
 * folder without permission to write or one that other people can read. Answers
 * with the copies of an interrupted run that could not be removed. */
export async function checkSettings(target, program, launch, env = {}, rights = inheritedRights) {
  const folder = path.dirname(target.file), link = linkOn(target);
  if (link) throw new SetupError('file_link', { file: link });
  const left = await discardAll(leftovers(folder, 'wolf'));
  prepare(read(target), target.file, program, 'placeholder', launch);
  const release = await makeFolder(folder), other = path.join(folder, draftName('wolf'));
  try {
    const { draft, handle } = await emptyDraft(target, env, rights);
    fs.closeSync(handle);
    try { await secondName(draft, other); } finally { for (const rest of [draft, other]) await discard(rest); }
  } finally { await release(); }
  return left;
}

/** Enters the key. The program may be running and save its own settings at any
 * time, so every attempt starts from the file as it is now. Answers with what
 * plan() says about the entry. An error says with `changed` that the key is
 * in the file all the same. Both carry with `left` the copies that could not be
 * removed.
 *
 * The old file keeps a second name until the new one is in place. So a program
 * that writes into it in the very last moment is noticed, gets its version
 * back, and setup starts again from there. One gap remains: a program that puts
 * a whole new file there itself, between the last look and the exchange. That
 * takes less than a millisecond, and nothing here could notice it. */
export async function saveSettings(target, program, key, launch, env = {}, rights = inheritedRights) {
  const { file } = target, folder = path.dirname(file);
  read(target);
  const release = await makeFolder(folder);
  const left = [];
  let changed = false;
  try {
    for (let attempt = 0; attempt < 20; attempt++) {
      const { draft, handle } = await emptyDraft(target, env, rights), kept = path.join(folder, draftName('wolf'));
      try {
        const before = read(target);
        let settings;
        try {
          settings = prepare(before, file, program, key, launch);
          fs.writeFileSync(handle, settings.next);
          fs.fsyncSync(handle);
        } finally { fs.closeSync(handle); }
        if (before === null) {
          // Where nothing was, a file that has appeared since then stays.
          if (read(target) === null) { await secondName(draft, file); changed = true; }
        } else {
          await secondName(file, kept);
          // Windows may refuse for seconds, so every try compares again.
          changed = await patiently(() => { if (!read(target)?.equals(before)) return false; fs.renameSync(draft, file); return true; });
          if (changed && !fs.readFileSync(kept).equals(before)) {
            // Unless the program has already saved once more, into the new file.
            if (fs.readFileSync(file, 'utf8') === settings.next) await patiently(() => fs.renameSync(kept, file));
            changed = false;
          }
        }
        if (changed) return Object.assign(settings, { left });
      } catch (error) {
        if (changed || !['EEXIST', 'ENOENT'].includes(error.code)) throw error;
      } finally { left.push(...await discardAll([draft, kept])); }
      await pause(100);
    }
    throw new SetupError('file_busy', { file });
  } catch (error) {
    throw Object.assign(error, { changed, left });
  } finally { if (!changed) await release(); }
}
