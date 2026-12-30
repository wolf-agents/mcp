// Connects one program with Wolf-Agents: a lasting copy of this package, the
// API key and the entry "wolf-agents" in the settings of the program. The key comes
// from a hidden input or from the clipboard, so that it never reaches a chat,
// a command line or a log, even when an assistant runs this command.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { Writable } from 'node:stream';
import { createInterface } from 'node:readline';
import { setTimeout as pause } from 'node:timers/promises';
import { WolfClient, configuration } from './client.mjs';
import { supportsNode } from './config.mjs';
import { openClipboard } from './clipboard.mjs';
import { SetupError, checkSettings, destination, heldKey, install, lastingNode, placeNames, saveSettings } from './setup-files.mjs';
import { serverName } from './setup-format.mjs';
import { present, running } from './setup-program.mjs';
import { languages, speaker } from './setup-text.mjs';

export const programs = {
  'claude-code': 'Claude Code', 'claude-desktop': 'Claude Desktop', codex: 'ChatGPT / Codex',
  antigravity: 'Google Antigravity', vscode: 'VS Code', cursor: 'Cursor / Grok Build',
};
// Any program besides these. It gets the lasting copy and its entry shown. No settings, no clipboard and no key are touched for it.
const other = 'other';
// Fixed on purpose. No option or variable can send a key anywhere else.
const origin = 'https://app.wolf-agents.com';
// Assistants often stop a command after two minutes. This ends before that, with a sentence that says how to go on.
const patience = 100;
// Somebody at a terminal may still have to create the key, and can end the waiting with Ctrl+C.
const patienceAtTerminal = 600;
// What assistants set for the commands they run. Some of them give a command a terminal as well.
const assistants = ['CLAUDECODE', 'AI_AGENT', 'CODEX_CI', 'CODEX_THREAD_ID', 'GEMINI_CLI', 'CURSOR_AGENT'];
const personalInput = (input, env) => Boolean(input.isTTY) && !assistants.some(name => env[name]);

/** Whether a person sees what this command says and can answer: input and output are a terminal and nothing points to an assistant. */
const seenByPerson = (input, output, env) => personalInput(input, env) && Boolean(output.isTTY) && env.TERM !== 'dumb';
/** How many seconds to wait for the key. The long time is only for a person who sees the command wait. */
export const waitingTime = (...where) => seenByPerson(...where) ? patienceAtTerminal : patience;

/** The API key, if this text is one and nothing else: a number, a bar, our
 * prefix, 40 characters and their CRC-32. The checksum tells a complete key
 * from any other text without asking the server, the prefix one of ours from
 * those of other Laravel applications. */
export function keyIn(text) {
  const [, key, random, checksum] = /^\s*(\d{1,19}\|wolfagents_([A-Za-z0-9]{40})([0-9a-f]{8}))\s*$/u.exec(text) ?? [];
  return key && zlib.crc32(random).toString(16).padStart(8, '0') === checksum ? key : null;
}

/** The command as the portal shows it. It starts in the user folder: in the
 * folder of a project, npx would run a package that lies there or ask the
 * registry that the project names. `before` is set for this one run. */
export function commandLine(platform, options = '', before = {}) {
  const set = Object.entries(before);
  return platform === 'win32' ? `${set.map(([name, value]) => `$env:${name}='${value}'; `).join('')}cd ~; npx.cmd -y @wolf-agents/mcp@latest setup${options}`
    : `cd ~ && ${set.map(([name, value]) => `${name}='${value}' `).join('')}npx -y @wolf-agents/mcp@latest setup${options}`;
}

const setting = (env, name) => env[name] ?? env[name.toLowerCase()];
/** What this computer needs to reach the platform through a company network.
 * Programs start their servers without the variables of the terminal, so the
 * entry has to carry them. */
export function networkSettings(env) {
  const names = env.NODE_USE_ENV_PROXY === '1' ? ['NODE_USE_ENV_PROXY', 'HTTPS_PROXY', 'NO_PROXY'] : [];
  if (env.NODE_USE_SYSTEM_CA === '1') names.push('NODE_USE_SYSTEM_CA');
  return Object.fromEntries([...names.map(name => [name, setting(env, name)]), ['NODE_EXTRA_CA_CERTS', env.NODE_EXTRA_CA_CERTS && path.resolve(env.NODE_EXTRA_CA_CERTS)]].filter(([, value]) => value));
}
const networkNames = ['NODE_USE_ENV_PROXY', 'HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'NO_PROXY', 'NODE_USE_SYSTEM_CA', 'NODE_EXTRA_CA_CERTS'];

// No check has this number.
const unknownCheck = '00000000-0000-0000-0000-000000000000';
/** Asks the platform with the requests behind usage_get and scan_status. They use no check. Answers with a reason against this key, or with
 * the usage and whether the key may run checks. The usage alone does not say that, because a key for reports may read it as well. Without a
 * clear answer to both nothing gets entered. */
async function check(key, env, interval, fetchImpl = globalThis.fetch) {
  let cause;
  const watched = async (...request) => { try { return await fetchImpl(...request); } catch (error) { cause = error.cause?.code ?? error.code; throw error; } };
  try {
    const config = configuration({ WOLF_AGENTS_API_ORIGIN: origin, WOLF_AGENTS_API_KEY: key, NODE_TLS_REJECT_UNAUTHORIZED: env.NODE_TLS_REJECT_UNAUTHORIZED });
    const client = new WolfClient(config, { fetchImpl: watched, timeoutMs: 8_000, budgetMs: 15_000, maxRetries: 1 });
    const usage = await client.usage();
    const deadline = Date.now() + 15_000;
    for (let turn = 0; turn < 2; turn++) {
      if (turn) await pause(interval);
      const mayCheck = await client.getJob(unknownCheck, { deadline }).then(() => undefined, ({ status }) => ({ 403: false, 404: true })[status]);
      if (mayCheck !== undefined) return { usage, mayCheck };
    }
    throw new SetupError('permission_unknown');
  } catch (error) {
    if (error instanceof SetupError) throw error;
    if (error.status === 401) return { reason: 'key_invalid' };
    if (error.status === 403) return { reason: 'key_forbidden' };
    if (error.status === 429) throw new SetupError('too_many');
    if (error.code === 'configuration_tls_verification_required') throw new SetupError('tls');
    // Node.js trusts neither the certificates of the system nor the proxy of the terminal by itself. npm does, so it has come this far.
    if (/CERT|SIGNATURE|ISSUER/u.test(cause ?? '')) throw new SetupError(env.NODE_USE_SYSTEM_CA === '1' ? 'certificate_missing' : 'certificate');
    if (!error.status && env.NODE_USE_ENV_PROXY !== '1' && (setting(env, 'HTTPS_PROXY') || env.npm_config_https_proxy || env.npm_config_proxy)) throw new SetupError('proxy');
    throw new SetupError('unreachable');
  }
}

const plans = { api: null, studio10: 'Business 10', studio25: 'Business 25', studio50: 'Business 50' };
/** What tells one account from another without naming anybody: its plan or its free checks. */
export function account({ period, free_checks: free } = {}, say) {
  const counts = (...values) => values.every(value => Number.isSafeInteger(value) && value >= 0);
  if (typeof period?.plan === 'string' && Object.hasOwn(plans, period.plan) && counts(period.scans?.used, period.scans?.limit)) {
    const plan = plans[period.plan] ?? say('plan_api');
    return ['account_plan', { plan, used: period.scans.used, limit: period.scans.limit }];
  }
  if (!period && counts(free?.available, free?.limit)) return ['account_free', { left: free.available, limit: free.limit }];
}

function options(args) {
  if (args.some(arg => /\d\|[A-Za-z0-9]{8}/u.test(arg))) throw new SetupError('key_in_command');
  try {
    const { values } = parseArgs({ args, options: { program: { type: 'string' }, 'key-from-clipboard': { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' } } });
    if (values.program !== undefined && values.program !== other && !Object.hasOwn(programs, values.program)) throw new Error('unknown_program');
    return values;
  } catch { throw new SetupError('usage'); }
}

/** The entry for a program that setup does not know, in the form that most of them read, and its values one by one. The key stays a placeholder. */
function entryFor({ node, server, network }, say) {
  const env = { WOLF_AGENTS_API_ORIGIN: origin, WOLF_AGENTS_API_KEY: say('key_placeholder') };
  return { entry: JSON.stringify({ mcpServers: { [serverName]: { command: node, args: [server], env } } }, null, 2),
    // Named only. The address of a proxy may hold a password.
    names: Object.keys(network).join(', '),
    values: [['command', node], ['args', server], ...Object.entries(env)].map(([name, value]) => `  ${name}: ${value}`).join('\n') };
}

/** Hidden lines from the terminal. Nothing is echoed, not even a pasted text. */
function terminal(input) {
  const silent = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const reader = createInterface({ input, output: silent, terminal: true, historySize: 0 });
  let cancelled = false;
  reader.on('SIGINT', () => { cancelled = true; reader.close(); });
  const lines = reader[Symbol.asyncIterator]();
  const proceed = () => { if (cancelled) throw new SetupError('cancelled'); };
  return {
    async line() {
      const { value, done } = await lines.next();
      if (done) throw new SetupError('cancelled');
      return value.trim();
    },
    proceed,
    close: () => reader.close(),
  };
}

const yes = /^(?:y|yes|j|ja)$/iu, no = /^(?:n|no|nein)$/iu;
// What an entry that was made by hand may still hold instead of a key.
const placeholders = Object.values(languages).map(texts => texts.key_placeholder);

export async function setup({ args = process.argv.slice(3), input = process.stdin, output = process.stdout, env = process.env,
  home = os.homedir(), platform = process.platform, say = speaker(), fetchImpl, seconds = waitingTime(input, output, env), interval = 700,
  notice = 5_000, root = fileURLToPath(new URL('..', import.meta.url)), node = process.versions.node, uid = process.getuid?.(),
  runs = running, installed = present } = {}) {
  const command = commandLine(platform), choices = [...Object.keys(programs), other], values = { command, version: node, programs: choices.join(', '), count: choices.length };
  const tell = (text, more) => output.write(`${say(text, { ...values, ...more })}\n`);
  // Whole minutes as long as there are some, so that nobody has to count in seconds.
  const waiting = left => { values.time = left < 120 ? say('seconds', { count: Math.max(1, Math.round(left)) }) : say('minutes', { count: Math.floor(left / 60) }); };
  waiting(seconds);
  let ask, program, target, file, clipboard, copiedKey, refused, held, entered = false, slow = false;
  // Copies of the settings that could not be removed.
  const left = [];
  // The key that the program has now may work, so it is worth a question.
  const replacesAnother = key => Boolean(held) && held !== key && !placeholders.includes(held);
  // Says once that a check is still under way when it takes a while.
  const patiently = async work => {
    const timer = slow ? undefined : setTimeout(() => { slow = true; tell('slow'); }, notice);
    try { return await work; } finally { clearTimeout(timer); }
  };
  try {
    const chosen = options(args), interactive = personalInput(input, env);
    if (chosen.help) {
      tell('help', { longest: say('minutes', { count: patienceAtTerminal / 60 }), short: say('seconds', { count: patience }) });
      return 0;
    }
    if (!supportsNode(node)) throw new SetupError('node');
    // Somebody who works as root, as in a container, is fine. With sudo everything would belong to the wrong user.
    if (uid === 0 && (env.SUDO_UID || env.DOAS_USER || fs.statSync(home).uid !== 0)) throw new SetupError('root');
    program = chosen.program;
    if (!program && !interactive) throw new SetupError('no_program');
    if (!chosen['key-from-clipboard'] && !interactive && program !== other) throw new SetupError('no_terminal');
    if (interactive && !(program && chosen['key-from-clipboard'])) ask = terminal(input);
    if (!program) {
      output.write(`${say('choose')}\n${choices.map((name, index) => `  ${index + 1}  ${programs[name] ?? say('other_name')}`).join('\n')}\n`);
      while (!program) {
        output.write(`${say('number', values)} `);
        program = choices[Number(await ask.line()) - 1];
        output.write('\n');
      }
    }
    if (program === other) {
      // The general command offers "Other program" in its menu. This choice
      // always gives the template without ever opening the clipboard.
      if (chosen.program && chosen['key-from-clipboard']) throw new SetupError('other_clipboard');
      file = path.join(home, '.wolf-agents', 'mcp');
      const { names, ...shown } = entryFor({ node: lastingNode(env), server: await install(root, home), network: networkSettings(env) }, say);
      tell('other_entry', shown);
      if (names) tell('other_network', { names });
      return 0;
    }
    // The terminal goes back to normal, so that Ctrl+C ends the waiting below.
    if (chosen['key-from-clipboard']) { ask?.close(); ask = undefined; }
    Object.assign(values, { name: program, program: programs[program] });
    const again = before => commandLine(platform, ` --program ${program}${chosen['key-from-clipboard'] ? ' --key-from-clipboard' : ''}`, before);
    values.withProxy = again({ ...setting(env, 'HTTPS_PROXY') ? {} : { HTTPS_PROXY: say('proxy_address') }, NODE_USE_ENV_PROXY: '1' });
    values.withSystem = again({ NODE_USE_SYSTEM_CA: '1' });
    values.withFile = again({ NODE_EXTRA_CA_CERTS: say('certificate_file') });
    // Which file Claude Desktop reads there depends on how it was installed, and its own button may open another one.
    if (program === 'claude-desktop' && platform === 'win32') throw new SetupError('desktop_windows');
    target = destination(program, { home, platform, env });
    file = target.file;
    clipboard = chosen['key-from-clipboard'] ? openClipboard(env, platform) : undefined;
    // Somebody at a terminal can paste the key instead. An assistant cannot, it gets the command for that.
    const withoutClipboard = () => {
      const tools = platform === 'linux' ? ' (wl-clipboard, xclip, xsel)' : '';
      if (!seenByPerson(input, output, env)) throw new SetupError('no_clipboard', { tools });
      clipboard?.close();
      clipboard = undefined;
      ask = terminal(input);
      tell('hidden_instead', { tools });
    };
    if (clipboard === null) withoutClipboard();
    const end = Date.now() + seconds * 1000;

    // Everything that can fail without a key fails before anybody copies one.
    const launch = { origin, node: lastingNode(env), server: 'node_modules/@wolf-agents/mcp/bin/mcp.mjs', network: networkSettings(env) };
    left.push(...await patiently(checkSettings(target, program, launch, env)));
    held = heldKey(target, program, launch);
    try { launch.server = await install(root, home); } catch (error) { file = path.join(home, '.wolf-agents', 'mcp'); throw error; }

    const variable = placeNames[program];
    // Before the key is read, so that nobody finds out afterwards that it went to another account.
    tell(variable && file !== destination(program, { home, platform, env: {} }).file ? 'own_target' : 'target', { file, variable });

    // A key that was there before this command waited for one. As soon as something else was there, every key has been copied for it.
    // undefined until the clipboard could be read once.
    let early;
    // The key in the clipboard, null without one, and undefined when the clipboard could not be read this time.
    const copied = async () => {
      const text = await clipboard.read();
      if (text === undefined) throw new SetupError('too_slow');
      if (text === false) return undefined;
      if (text === null) { withoutClipboard(); return null; }
      const fits = keyIn(text);
      copiedKey = fits ?? undefined;
      early = early === undefined || early === fits ? fits : null;
      return fits;
    };
    let found = clipboard && await patiently(copied());

    let open = await runs(program, env, platform);
    const waited = open;
    if (open) tell('running');
    while (open) {
      if (Date.now() >= end) throw new SetupError('still_running');
      await pause(interval);
      ask?.proceed();
      open = await runs(program, env, platform);
    }

    /** Asks the person at the terminal. Only a clear yes or no counts. undefined when something else has been copied instead of an answer. */
    const agreed = async (question, more) => {
      const asked = ask ?? terminal(input);
      try {
        for (;;) {
          output.write(`${say(question, { ...values, ...more })} `);
          let typed;
          const line = asked.line().then(text => { typed = text; });
          line.catch(() => {});
          while (typed === undefined) {
            await (clipboard ? Promise.race([line, pause(interval)]) : line);
            if (typed !== undefined) break;
            const text = await clipboard.read();
            if (typeof text === 'string' && keyIn(text) !== found) { output.write('\n'); return undefined; }
            if (Date.now() >= end) throw new SetupError('no_other_key');
          }
          asked.proceed();
          // What was typed is never shown, because somebody may paste a key here. What it was taken for is.
          const answer = yes.test(typed) ? true : no.test(typed) ? false : undefined;
          output.write(`${answer === undefined ? '' : say(answer ? 'yes' : 'no')}\n`);
          if (answer !== undefined) return answer;
        }
      } finally { if (asked !== ask) asked.close(); }
    };
    let questioned = false;
    /** Whether the key goes into the settings. One that may not run checks, and one that was not copied for this and would take the
     * place of another, need the yes of a person. */
    const accepted = async ({ reason, usage, mayCheck }) => {
      if (reason) { output.write(`${say(reason)}${clipboard ? ` ${say('another')}` : ''}\n`); return false; }
      const person = !clipboard || seenByPerson(input, output, env);
      held = heldKey(target, program, launch);
      if (!mayCheck) {
        if (!person) { tell('no_checks'); return false; }
        // The question names the key that would be replaced, so one yes is enough.
        return agreed('no_checks_question', { replaces: replacesAnother(found) ? ` ${say('replaces', values)}` : '' });
      }
      if (found !== early || !replacesAnother(found)) return true;
      const known = account(usage, say), more = { account: known ? ` ${say(...known)}` : '' };
      if (!person) throw new SetupError('copied_before', more);
      questioned = true;
      return agreed('replace_question', more);
    };

    let key, answer;
    if (waited || slow) waiting((end - Date.now()) / 1000);
    if (clipboard && waited) found = await copied();
    // A failed look does not say that the same key is still there.
    const settled = async () => {
      let latest = await copied();
      while (latest === undefined && Date.now() < end) { await pause(interval); latest = await copied(); }
      if (latest === undefined) throw new SetupError('clipboard_unread');
      return latest;
    };
    for (let prompted = false, seen = false; clipboard;) {
      if (found && found !== refused) {
        seen = true;
        answer = await patiently(check(found, env, interval, fetchImpl));
        // A key copied while this one was being checked is the one that counts. Whoever has taken this one out of the clipboard does not want it.
        let agrees, same = await settled() === found;
        if (same) {
          agrees = await accepted(answer);
          if (agrees === false) refused = found;
          // The program may have been opened again in the meantime.
          if (agrees && await runs(program, env, platform)) throw new SetupError('still_running');
          same = await settled() === found;
          if (agrees && same) { key = found; break; }
        }
        if (!same) {
          found = clipboard && await settled();
          if (found) continue;
          if (clipboard && agrees !== false) tell('withdrawn');
        }
      }
      if (!clipboard) break;
      if (!prompted) tell('copy', { stop: interactive ? ` ${say('stop')}\n${say('resume')}` : '' });
      prompted = true;
      if (Date.now() >= end) throw new SetupError(found === undefined ? 'clipboard_unread' : seen ? 'no_other_key' : 'no_key');
      await pause(interval);
      found = await copied();
    }
    while (!key) {
      output.write(`${say('paste', values)} `);
      while (!(found = keyIn(await ask.line()))) output.write(`\n${say('incomplete')} `);
      output.write('\n');
      answer = await patiently(check(found, env, interval, fetchImpl));
      ask.proceed();
      if (!await accepted(answer)) continue;
      if (await runs(program, env, platform)) throw new SetupError('still_running');
      key = found;
    }
    const settings = await patiently(saveSettings(target, program, key, launch, env)), { restricted, projects } = settings;
    left.push(...settings.left);
    // The entry is made. Whatever happens now, it stays.
    entered = true;
    if (clipboard) {
      const holds = async () => {
        let text = await clipboard.read();
        for (let turn = 0; text === false && turn < 4; turn++) { await pause(interval); text = await clipboard.read(); }
        return typeof text === 'string' ? keyIn(text) === key : undefined;
      };
      // Cleared only right after it was seen to hold this key, because anything else belongs to the user.
      let still = await holds();
      if (still) { await clipboard.clear(); still = await holds(); }
      copiedKey = undefined;
      if (still !== false) tell(still ? 'clipboard_kept' : 'clipboard_unknown');
    }
    // "Done" only when the program can use the entry.
    if (!installed(program, target, { home, platform, env })) tell('entered_missing', { file });
    else if (restricted) tell(`entered_${restricted}`, { file });
    else {
      tell(!answer.mayCheck ? 'entered_no_checks' : program === 'claude-desktop' && open === false ? 'done_closed' : 'done');
      tell('place', { file });
    }
    if (open === undefined) tell('maybe_running');
    if (projects) tell('own_projects', { count: projects });
    if (clipboard && early === key && !questioned) {
      const known = account(answer.usage, say);
      tell('found_early', { account: known ? ` ${say(...known)}` : '' });
    }
    if (!clipboard) tell('pasted');
    if (Object.keys(launch.network).length) tell('network_kept', { file });
    // The check above went through the network of this terminal, so it says nothing about what an older entry still names.
    const older = networkNames.filter(name => Object.hasOwn(settings.env, name) && !Object.hasOwn(launch.network, name));
    if (older.length) tell('network_old', { file, names: older.join(', ') });
    if (left.length) tell('left_behind', { files: left.join('\n') });
    return 0;
  } catch (error) {
    // Only known reasons and codes of the system. A message could quote the settings or the key.
    const known = error instanceof SetupError;
    const reason = known ? error.reason : ['EACCES', 'EPERM', 'EROFS'].includes(error?.code) ? 'file_access' : 'failed';
    const code = /^[A-Z][A-Z0-9_]{1,40}$/u.test(error?.code ?? '') ? error.code : 'unexpected';
    if (ask) output.write('\n');
    tell(reason, { file, code, ...(known ? error.values : {}) });
    left.push(...error?.left ?? []);
    if (left.length) tell('left_behind', { files: left.join('\n') });
    if (entered || error?.changed) {
      tell('changed', { file });
      if (copiedKey) tell('clipboard_unknown');
      return 1;
    }
    if (reason !== 'usage') tell('unchanged');
    if (reason === 'cancelled') tell('resume');
    // 2: nothing is wrong, the same command can simply run again.
    const status = ['no_key', 'no_other_key', 'copied_before', 'permission_unknown', 'clipboard_unread', 'unreachable', 'too_many', 'too_slow', 'file_busy', 'still_running'].includes(reason) ? 2 : 1;
    // The next run takes a key that is there already, unless it was refused or the program has another one.
    if (copiedKey && reason !== 'copied_before') tell(status === 2 && copiedKey !== refused && !replacesAnother(copiedKey) ? 'clipboard_ready' : 'clipboard_kept');
    return status;
  } finally { ask?.close(); clipboard?.close(); }
}
