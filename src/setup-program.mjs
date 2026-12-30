// What setup finds out about the chosen program itself: whether it is on this
// computer and whether it is running. Only names of files and processes are read.
import fs from 'node:fs';
import path from 'node:path';
import { find, run } from './clipboard.mjs';

// The command, the app of a Mac and the folders in the user folder that a program makes for itself.
const signs = {
  'claude-code': [['claude'], [], ['.claude']],
  'claude-desktop': [['claude-desktop'], ['Claude'], []],
  codex: [['codex'], ['Codex', 'ChatGPT'], ['.codex']],
  antigravity: [['antigravity', 'agy'], ['Antigravity'], ['.antigravity', '.gemini/antigravity']],
  vscode: [['code', 'copilot'], ['Visual Studio Code'], ['.vscode', '.copilot']],
  cursor: [['cursor', 'cursor-agent', 'grok'], ['Cursor'], ['.cursor', '.grok']],
};

/** Whether the program has left anything here besides the file that setup writes itself. */
export function present(program, { file }, { home, platform, env }) {
  const [commands, apps, folders] = signs[program];
  const used = folder => {
    try { return fs.readdirSync(folder).some(name => path.join(folder, name) !== file && !name.startsWith('.wolf-')); } catch { return false; }
  };
  const endings = platform === 'win32' ? ['.exe', '.cmd'] : [''];
  return commands.some(name => endings.some(ending => find(name + ending, env)))
    || platform === 'darwin' && apps.some(name => ['/Applications', path.join(home, 'Applications')].some(folder => fs.existsSync(path.join(folder, `${name}.app`))))
    // The folder of the settings counts as well, where only this program has one.
    || [...folders.map(name => path.join(home, name)), ...program === 'antigravity' || program === 'claude-code' ? [] : [path.dirname(file)]].some(used);
}

/** Whether the program is running and would write its older settings over the
 * new entry. Only Claude Desktop does that: it keeps its settings in memory.
 * undefined when this system does not say. */
export async function running(program, env, platform) {
  if (program !== 'claude-desktop') return false;
  const own = process.getuid?.();
  if (platform === 'darwin') {
    // The exact name, so that neither the windows of the app nor the command claude count.
    const { ok, code } = await run(['/usr/bin/pgrep', ...own === undefined ? [] : ['-U', String(own)], '-x', 'Claude'], env, true);
    return ok || (code === 1 ? false : undefined);
  }
  if (platform !== 'linux') return undefined;
  try {
    return fs.readdirSync('/proc').some(id => {
      // The app itself, not the helpers beside it. After an update the system calls the old file deleted.
      try { return /^\d+$/u.test(id) && fs.statSync(`/proc/${id}`).uid === own && /\/claude-desktop(?: \(deleted\))?$/u.test(fs.readlinkSync(`/proc/${id}/exe`)); } catch { return false; }
    });
  } catch { return undefined; }
}
