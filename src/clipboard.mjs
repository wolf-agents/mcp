// Reads and clears the clipboard with the tools that each system brings along.
// Its content stays in this process: it is never printed, stored or sent.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const unix = [
  { display: 'WAYLAND_DISPLAY', read: ['wl-paste', '--no-newline', '--type', 'text'], clear: ['wl-copy', '--clear'] },
  { display: 'DISPLAY', read: ['xclip', '-selection', 'clipboard', '-out'], clear: ['xclip', '-selection', 'clipboard', '-in'] },
  { display: 'DISPLAY', read: ['xsel', '--clipboard', '--output'], clear: ['xsel', '--clipboard', '--clear'] },
];

// npx puts the node_modules/.bin folders of the current project first on the
// search path. A project must not decide which program reads the clipboard.
export function find(name, env) {
  for (const folder of (env.PATH ?? '').split(path.delimiter)) {
    if (!path.isAbsolute(folder) || folder.split(/[\\/]/u).includes('node_modules')) continue;
    const file = path.join(folder, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return file;
    } catch { /* The next folder may have it. */ }
  }
}

/** A program of Windows itself by its full path, so that nothing on the search path can take its place. */
export const system32 = (env, ...names) => path.win32.join(env.SystemRoot ?? 'C:\\Windows', 'System32', ...names);
// A key from the environment of this process is none of the tool's business.
const inherited = env => Object.fromEntries(Object.entries(env).filter(([name]) => name.toUpperCase() !== 'WOLF_AGENTS_API_KEY'));

/** Runs one tool. `late` says that it gave no answer in time and was ended. */
export function run([file, ...args], env, reads, limit = 15_000) {
  return new Promise(resolve => {
    // xclip stays in the background to serve an empty clipboard. It must not hold a pipe of this process.
    const child = spawn(file, args, { env: inherited(env), stdio: ['pipe', ...(reads ? ['pipe', 'pipe'] : ['ignore', 'ignore'])],
      windowsHide: true, timeout: limit });
    // No input, which is what empties the clipboard with pbcopy, xclip and clip. A tool may end before it looks.
    child.stdin?.on('error', () => {}).end();
    const text = ['', ''];
    [child.stdout, child.stderr].forEach((stream, index) => stream?.setEncoding('utf8').on('data', chunk => {
      if (text[index].length < 65_536) text[index] += chunk;
    }));
    child.once('error', () => resolve({ ok: false, code: null, text: '', problem: '' }));
    child.once(reads ? 'close' : 'exit', code => resolve({ ok: code === 0, code, late: child.killed, text: text[0], problem: text[1] }));
  });
}

/** What Windows PowerShell does as long as setup waits: it looks into the
 * clipboard and writes one line each time, the text if it has the form of a key,
 * nothing if it has not, and a question mark if the clipboard could not be read.
 * Commands such as Get-Clipboard are left out on purpose.
 * Before the first one PowerShell searches all installed modules, and that can
 * take longer than half a minute. */
export const windowsScript = parent => [
  "$ErrorActionPreference = 'Stop'",
  "[void][Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms')",
  // It ends with setup, however that ends, and after a quarter of an hour in any case.
  `for ($turn = 0; $turn -lt 3000; $turn++) { try { [void][Diagnostics.Process]::GetProcessById(${parent}) } catch { exit }`,
  "$text = '?'",
  "try { $text = [System.Windows.Forms.Clipboard]::GetText(); if ($text -notmatch '^\\s*[0-9]+\\|[A-Za-z0-9_]+\\s*$') { $text = '' } } catch { }",
  '[Console]::Out.WriteLine($text.Trim())',
  '[Threading.Thread]::Sleep(300) }',
].join('; ');

/** One Windows PowerShell for the whole wait, because every start takes a while. */
function windowsClipboard(env, limit) {
  const shell = system32(env, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (!fs.existsSync(shell)) return null;
  const child = spawn(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Sta', '-Command', windowsScript(process.pid)],
    { env: inherited(env), stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  const waiting = [];
  let rest = '', ended = false;
  const answer = text => { for (const resolve of waiting.splice(0)) resolve(text); };
  const end = () => { ended = true; answer(null); };
  child.once('error', end).once('close', end);
  child.stdout.setEncoding('latin1').on('data', chunk => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop();
    for (const line of lines) answer(line.trim());
  });
  const next = () => ended ? null : new Promise(resolve => {
    const timer = setTimeout(resolve, limit);
    waiting.push(text => { clearTimeout(timer); resolve(text); });
  });
  return {
    // The first line may have been on its way before this question, the second was not.
    async read() {
      const first = await next(), text = typeof first === 'string' ? await next() : first;
      return text === '?' ? false : text;
    },
    // It fails while another program has the clipboard open, which lasts a moment.
    async clear() { for (let turn = 0; turn < 3 && !(await run([system32(env, 'clip.exe')], env, false)).ok; turn++); },
    close: () => { child.kill(); },
  };
}

// What the tools of Linux say when there is nothing, or nothing with a text such as a picture.
const nothing = /nothing is copied|no selection|no suitable type|no owner|not available/iu;

/** The clipboard of this computer, or null where this system or session has none.
 * Reading it gives the text, '' when there is surely none, false when it could
 * not be read this time, null when the session turns out to have no clipboard,
 * and undefined when Windows gave no answer in time. */
export function openClipboard(env, platform, limit = 60_000) {
  if (platform === 'win32') return windowsClipboard(env, limit);
  for (const known of platform === 'darwin' ? [{ read: ['pbpaste'], clear: ['pbcopy'] }] : unix) {
    if (known.display && !env[known.display]) continue;
    const [read, clear] = [find(known.read[0], env), find(known.clear[0], env)];
    if (read && clear) return {
      async read() {
        const { ok, text, problem } = await run([read, ...known.read.slice(1)], env, true);
        return ok ? text : /display|wayland|compositor/iu.test(problem) ? null : nothing.test(problem) ? '' : false;
      },
      clear: () => run([clear, ...known.clear.slice(1)], env, false),
      close() {},
    };
  }
  return null;
}
