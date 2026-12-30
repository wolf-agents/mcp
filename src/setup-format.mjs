// Edit the launch values of the server "wolf-agents" and no other. In TOML
// everything else stays as it is, letter by letter. JSON is written anew: every
// other value stays, spaces and line ends become uniform. Whatever this file
// cannot read with certainty is refused before anything is written.

/** The name of our entry in the settings of every program. */
export const serverName = 'wolf-agents';
const tools = ['usage_get', 'scan_start', 'scan_status'];
const defaults = {
  'claude-code': { type: 'stdio' }, 'claude-desktop': {}, cursor: { type: 'stdio' },
  antigravity: { enabledTools: tools }, vscode: { type: 'stdio', tools }
};

// What a program calls the tools that an entry may use, and those that it may not.
const lists = ['enabled_tools', 'enabledTools', 'tools', 'disabled_tools', 'disabledTools'];

function requireShape(ok) {
  if (!ok) throw new Error('unsupported_configuration');
}

const node = /(?:^|[\\/])node(?:js|[-._]?v?\d+(?:\.\d+)*)?(?:\.exe)?$/iu;
const npx = /(?:^|[\\/])npx(?:\.cmd|\.exe)?$/iu, cmd = /(?:^|[\\/])cmd(?:\.exe)?$/iu;
const ourPackage = /^@wolf-agents\/mcp(?:@[\w.^~-]+)?$/u, ourScript = /(?:^|[\\/])@wolf-agents[\\/]+mcp[\\/]+bin[\\/]+mcp\.mjs$/u;
const ourCommand = /(?:^|[\\/])wolf-agents-mcp(?:\.exe|\.cmd)?$/iu;
/** Only an entry that starts this package may be renewed, in one of the ways that its instructions have named: Node.js with our file, npx, or
 * the command by its name. Whatever else is called "wolf-agents" belongs to somebody else, also a program of the user around ours. */
function requireOurs(command, args) {
  if (command === undefined && args === undefined) return;
  if (typeof command === 'string') {
    if (ourCommand.test(command)) return;
    if (Array.isArray(args) && args.every(word => typeof word === 'string')) {
      if (node.test(command) && ourScript.test(args[0])) return;
      const viaCmd = cmd.test(command) && /^\/c$/iu.test(args[0]) && npx.test(args[1]);
      if (viaCmd || npx.test(command)) {
        const words = args.slice(viaCmd ? 2 : 0);
        if (ourPackage.test(words.find(word => !['-y', '--yes', '--'].includes(word)))) return;
      }
    }
  }
  throw Object.assign(new Error('foreign_entry'), { foreign: true });
}

function object(value) {
  requireShape(value !== null && typeof value === 'object' && !Array.isArray(value));
  return value;
}

function jsonChange(text, program, entry, seen) {
  const source = text.trim() || '{}';
  // Numbers of other programs keep their exact spelling.
  const data = object(JSON.parse(source, (_, value, context) => typeof value === 'number' ? JSON.rawJSON(context.source) : value));
  // JSON.parse silently drops the first of two equal names. Nothing may get lost here.
  const keys = [];
  for (const [token, property] of source.matchAll(/("(?:[^"\\]|\\.)*")\s*:|"(?:[^"\\]|\\.)*"|[{}]/gu)) {
    if (token === '{') keys.push(new Set());
    if (token === '}') keys.pop();
    if (property) {
      const key = JSON.parse(property);
      requireShape(!keys.at(-1).has(key));
      keys.at(-1).add(key);
    }
  }
  // Claude Code prefers the entry of a project to the common one. Such an entry may belong to another account, so it only gets counted.
  if (program === 'claude-code' && Object.hasOwn(data, 'projects')) {
    seen.set('projects', Object.values(object(data.projects)).filter(project => Object.hasOwn(Object(project?.mcpServers), serverName)).length);
  }
  const servers = Object.hasOwn(data, 'mcpServers') ? object(data.mcpServers) : (data.mcpServers = {});
  const old = Object.hasOwn(servers, serverName) ? object(servers[serverName]) : {};
  const env = Object.hasOwn(old, 'env') ? object(old.env) : {};
  // Antigravity uses serverUrl. A remote server can have no command at all.
  // Keep accepting bare tool preferences, but never repurpose another service's entry.
  const remote = ['url', 'serverUrl', 'httpUrl', 'sseUrl', 'headers'].some(name => Object.hasOwn(old, name))
    || Object.hasOwn(old, 'type') && !['stdio', 'local'].includes(old.type);
  const unidentified = old.command === undefined && old.args === undefined
    && (Object.keys(old).some(name => ![...lists, 'type', 'enabled', 'disabled', 'env'].includes(name))
      || Object.keys(env).length && !Object.hasOwn(env, 'WOLF_AGENTS_API_KEY'));
  requireOurs(remote || unidentified ? '' : old.command, old.args);
  for (const name of [...lists, 'enabled', 'disabled']) seen.set(name, old[name]);
  for (const [name, value] of Object.entries(env)) seen.get('env').set(name, String(value?.rawJSON ?? value));
  servers[serverName] = { ...Object.hasOwn(servers, serverName) ? old : defaults[program], ...entry, env: { ...env, ...entry.env } };
  return JSON.stringify(data, null, /^\{\r?\n([ \t]+)"/u.exec(source)?.[1] ?? 2) + '\n';
}

// A TOML key can only be used once. A table may get its name from a subtable
// first. Every [[array element]] has a fresh set of keys, including its subtables.
function declare(scope, parts, kind) {
  for (const part of parts.slice(0, -1)) {
    const child = scope.get(part);
    requireShape(kind === 'value' ? !child || ['implicit', 'dotted'].includes(child.kind) : child?.kind !== 'value');
    if (!child) scope.set(part, { kind: kind === 'value' ? 'dotted' : 'implicit', fields: new Map() });
    else if (kind === 'value') child.kind = 'dotted';
    scope = scope.get(part).fields;
  }
  const key = parts.at(-1), before = scope.get(key);
  requireShape(!before || kind === 'table' && before.kind === 'implicit' || kind === 'array' && before.kind === 'array');
  const fields = kind === 'value' ? undefined : before?.kind === 'implicit' ? before.fields : new Map();
  scope.set(key, { kind, fields });
  return fields;
}

// TOML of Codex. The file is read token by token, so that a name inside a
// comment, a text or another server never counts. Only the ranges of the four
// values are replaced; every other byte stays.
function tomlChange(text, entry, seen) {
  requireShape(!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|\r(?!\n)/u.test(text));
  const values = { command: entry.command, args: entry.args, ...entry.env };
  const end = text.includes('\r\n') ? '\r\n' : '\n';
  const required = ['command', 'args', 'WOLF_AGENTS_API_ORIGIN', 'WOLF_AGENTS_API_KEY'];
  const edits = new Map(), wolfTables = new Set();
  const ofWolf = path => path?.[0] === 'mcp_servers' && path[1] === serverName;
  const root = new Map();
  let table = [], fields = root, pos = 0;

  function take(pattern) {
    pattern.lastIndex = pos;
    const match = pattern.exec(text);
    if (match) pos = pattern.lastIndex;
    return match?.[0];
  }
  const space = () => take(/[ \t]*/y);
  const lines = () => take(/(?:[ \t]*(?:#[^\r\n]*)?\r?\n)*[ \t]*(?:#[^\r\n]*$)?/y);
  // Names may be bare, quoted and joined by dots.
  function name() {
    const parts = [];
    do {
      space();
      const part = take(/[A-Za-z0-9_-]+|"(?:[^"\\\r\n]|\\.)*"|'[^'\r\n]*'/y);
      requireShape(part);
      parts.push(part.startsWith('"') ? JSON.parse(part) : part.startsWith("'") ? part.slice(1, -1) : part);
      space();
    } while (take(/\./y));
    return parts;
  }
  function value(path, depth, line, stringItem = false) {
    requireShape(depth < 32);
    space();
    const start = pos;
    const quoted = take(/"""(?:[^"\\]|\\[^]|""?(?!"))*"""(?:"{0,2})|'''(?:[^']|''?(?!'))*'''(?:'{0,2})|"(?!"")(?:[^"\\\r\n]|\\.)*"|'(?!'')[^'\r\n]*'/y);
    // Do not mistake a # in a path for a comment, or discard a non-string
    // argument and then decide from the rest that this is our server.
    const wolf = ofWolf(path), key = path?.at(-1);
    const strings = wolf && path.length === 3 && (key === 'args' || lists.includes(key));
    const items = [];
    if (quoted?.startsWith('"')) requireShape(!/\\(?!["btnfre]|u[\da-fA-F]{4}|U[\da-fA-F]{8}|x[\da-fA-F]{2}|[ \t]*\r?\n)/u.test(quoted.replace(/\\\\/gu, '')));
    if (stringItem || wolf && path.length === 3 && key === 'command') {
      requireShape(quoted && !quoted.startsWith('"""') && !quoted.startsWith("'''"));
      const word = quoted.startsWith('"') ? JSON.parse(quoted) : quoted.slice(1, -1);
      if (stringItem) return word;
      seen.set(key, word);
    }
    if (strings) requireShape(text[pos] === '[');
    if (!quoted && take(/\[/y)) {
      lines();
      while (!take(/\]/y)) {
        const item = value(null, depth + 1, undefined, strings);
        if (strings) items.push(item);
        lines();
        if (take(/\]/y)) break;
        requireShape(take(/,/y));
        lines();
      }
    } else if (!quoted && take(/\{/y)) {
      const inline = new Map();
      space();
      if (!take(/\}/y)) {
        do { assignment(path, depth + 1, inline); space(); } while (take(/,/y));
        requireShape(take(/\}/y));
      }
    } else if (!quoted) {
      // true, numbers, dates and times
      requireShape(take(/(?:true|false|[+-]?(?:inf|nan))/y)
        || take(/(?:\d{4}-\d\d-\d\d[Tt ])?\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:[Zz]|[+-]\d\d:\d\d)?|\d{4}-\d\d-\d\d/y)
        || take(/0x[\da-fA-F](?:_?[\da-fA-F])*|0o[0-7](?:_?[0-7])*|0b[01](?:_?[01])*/y)
        || take(/[+-]?(?:0|[1-9](?:_?\d)*)(?:\.\d(?:_?\d)*)?(?:[Ee][+-]?\d(?:_?\d)*)?/y));
    }
    if (!wolf) return;
    if (path.length === 3 && key === 'url') requireOurs('');
    if (path.length === 3 && ['command', 'args'].includes(key) || path.length === 4 && path[2] === 'env' && Object.hasOwn(entry.env, key)) {
      requireShape(!edits.has(key) && (key === 'args' ? text[start] === '[' : quoted));
      edits.set(key, { start, stop: pos, replacement: JSON.stringify(values[key]), line, inline: depth > 0 });
    }
    // Strings of a list, the two switches and the variables, enough for plan().
    const raw = text.slice(start, pos);
    if (strings) seen.set(key, items);
    if (path.length === 3 && ['enabled', 'disabled'].includes(key)) {
      requireShape(raw === 'true' || raw === 'false');
      seen.set(key, raw === 'true');
    }
    if (path.length === 4 && path[2] === 'env') seen.get('env').set(key, raw.replace(/^("""|'''|["'])([^]*)\1$/u, '$2'));
  }
  function assignment(parent, depth, scope) {
    space();
    const line = pos, keys = name();
    requireShape(take(/=/y));
    declare(scope, keys, 'value');
    const path = parent && [...parent, ...keys];
    // A list of servers in one value cannot take a further table.
    requireShape(path?.[0] !== 'mcp_servers' || table[0] === 'mcp_servers' && path.length > 1 && (path[1] !== serverName || ofWolf(table)));
    value(path, depth, line);
  }
  while (lines(), pos < text.length) {
    if (take(/\[/y)) {
      const list = Boolean(take(/\[/y));
      table = name();
      requireShape(take(list ? /\]\]/y : /\]/y) && !(list && table[0] === 'mcp_servers'));
      fields = declare(root, table, list ? 'array' : 'table');
      if (ofWolf(table)) {
        const id = JSON.stringify(table);
        requireShape(!wolfTables.has(id));
        wolfTables.add(id);
      }
    } else assignment(table, 0, fields);
    space();
    take(/#[^\r\n]*/y);
    requireShape(pos === text.length || take(/\r?\n/y));
  }
  if (!wolfTables.has(JSON.stringify(['mcp_servers', serverName]))) {
    requireShape(!wolfTables.size);
    const added = [`[mcp_servers.${serverName}]`, 'command = ' + JSON.stringify(values.command), 'args = ' + JSON.stringify(values.args),
      'env = { ' + Object.entries(entry.env).map(([key, item]) => key + ' = ' + JSON.stringify(item)).join(', ') + ' }',
      'enabled_tools = ' + JSON.stringify(tools)];
    return text + (!text ? '' : text.endsWith('\n') ? end : end + end) + added.join(end) + end;
  }
  requireOurs(seen.get('command'), seen.get('args'));
  requireShape(required.every(key => edits.has(key)));
  // A variable that the entry does not have yet goes in front of the key, written the same way.
  const { line, inline } = edits.get('WOLF_AGENTS_API_KEY');
  const added = Object.keys(values).filter(key => !edits.has(key)).map(key => (inline || wolfTables.has(JSON.stringify(['mcp_servers', serverName, 'env'])) ? '' : 'env.')
    + key + ' = ' + JSON.stringify(values[key]) + (inline ? ', ' : end));
  if (added.length) edits.set(null, { start: line, stop: line, replacement: added.join('') });
  for (const { start, stop, replacement } of [...edits.values()].sort((a, b) => b.start - a.start)) {
    text = text.slice(0, start) + replacement + text.slice(stop);
  }
  return text;
}

/** What setup would write and what it has to know before it does: `next`, the
 * text of the settings with the server "wolf-agents" in it. `restricted`, what the
 * user has set for that server and setup leaves alone: 'off' when it is switched off,
 * 'limited' when it may not use all three tools for checks. `projects`, how many
 * projects of Claude Code have an entry "wolf-agents" of their own. `held`, the API key
 * that the entry has now. `env`, the variables that our program would start with. `network` holds further variables that this
 * computer needs to reach the platform. */
export function plan(text, program, key, { node, server, origin, network = {} }) {
  const entry = { command: node, args: [server], env: { WOLF_AGENTS_API_ORIGIN: origin, WOLF_AGENTS_API_KEY: key, ...network } };
  const edit = (source, seen) => program === 'codex' ? tomlChange(source, entry, seen) : jsonChange(source, program, entry, seen);
  requireShape(program === 'codex' || Object.hasOwn(defaults, program));
  // Some editors put an invisible mark in front of a file. It stays where it is.
  const mark = text.startsWith('\uFEFF') ? '\uFEFF' : '', seen = new Map([['env', new Map()]]), again = new Map([['env', new Map()]]);
  const next = edit(text.slice(mark.length), seen), held = seen.get('env').get('WOLF_AGENTS_API_KEY');
  // What was written must read back as the same entry.
  requireShape(edit(next, again) === next);
  const [codex, antigravity, copilot, codexNot, antigravityNot] = lists.map(name => {
    const list = seen.get(name) ?? undefined;
    requireShape(list === undefined || Array.isArray(list) && list.every(tool => typeof tool === 'string'));
    return list;
  });
  const allowed = codex ?? antigravity ?? copilot, refused = codexNot ?? antigravityNot ?? [];
  const limited = tools.some(tool => refused.includes(tool) || allowed && !allowed.includes('*') && !allowed.includes(tool));
  return {
    next: mark + next, held, projects: seen.get('projects') ?? 0,
    restricted: seen.get('enabled') === false || seen.get('disabled') === true ? 'off' : limited ? 'limited' : undefined,
    // Windows does not tell capital from small letters here.
    env: { ...Object.fromEntries([...seen.get('env')].map(([name, value]) => [name.toUpperCase(), value])), ...entry.env },
  };
}
