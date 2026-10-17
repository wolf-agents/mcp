#!/usr/bin/env node
// Fresh-install acceptance of exactly one packed tarball. It installs into an
// empty directory, talks raw newline-delimited JSON-RPC to the installed stdio
// server and runs the installed CI CLI against an in-process synthetic REST
// fixture on 127.0.0.1 (lab mode only). No checkout source, node_modules or SDK
// client is used for the system under test. Credentials are synthetic.
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { inspectTarball } from './tarball.mjs';

const run = promisify(execFile);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const jobId = '3bedee90-60c5-4648-84cc-7ecbcbe29b56', reportId = '59c7fe8e-393c-4c28-9694-553c9c718d5b';
const target = 'https://owned.example.test/';
const tools = { scan_start: false, scan_status: true, scan_raw_download: false, usage_get: true, report_options: true,
  studio_report_redeem: false, reports_list: true, report_status: true, report_download: false };

export function restFixture(token) {
  const state = { scans: 0, reports: 0, requests: 0, usageRequests: 0, failUsageOnce: true, failPosts: false, deny: false, keys: new Map() };
  const raw = JSON.stringify({ catalogVersion: '1.4', scanReliability: 'normal', score: { finalScore: 90 }, grade: { grade: 'A' }, allFindings: [],
    cors: { requestFailed: false }, rateLimit: { requestFailed: false }, serverInfo: { requestFailed: false },
    httpMethods: { requestFailed: false }, apiHeaders: { requestFailed: false }, errorHandling: { requestFailed: false } });
  const metadata = { id: jobId, kind: 'api', target, state: 'complete', quota_state: 'charged', accepted_at: '2026-10-17T00:00:00.000Z' };
  const job = { ...metadata, result: { id: jobId, kind: 'api', target, json: raw, digest: sha256(raw), measuredAt: '2026-10-17T00:00:01.000Z',
    versions: { publicSource: 'synthetic-acceptance', model: '1.4', catalog: '1.4' } } };
  const original = Buffer.from('synthetic acceptance original, not a real report\n'), contract = Buffer.from('synthetic acceptance contract\n');
  const report = { id: reportId, state: 'ready', quota_state: 'charged', variants: [],
    files: [{ name: 'report.pdf', bytes: original.length, sha256: sha256(original) }],
    contract: { name: 'wolf-report-contract.txt', bytes: contract.length, sha256: sha256(contract) } };
  const server = createServer(async (req, res) => {
    state.requests++;
    const send = (status, value, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(value)); };
    if (req.headers.authorization !== `Bearer ${token}` || state.deny) { send(401, { code: 'unauthenticated' }); return; }
    let body = ''; for await (const chunk of req) body += chunk;
    if (req.method === 'POST' && (req.url === '/api/jobs' || req.url === '/api/reports')) {
      if (state.failPosts) { send(503, { code: 'temporarily_unavailable' }, { 'Retry-After': '0' }); return; }
      const key = `${req.url} ${req.headers['idempotency-key']}`;
      if (state.keys.has(key) && state.keys.get(key) !== body) { send(409, { code: 'idempotency_conflict' }); return; }
      if (!state.keys.has(key)) { state.keys.set(key, body); if (req.url === '/api/jobs') state.scans++; else state.reports++; }
      send(202, req.url === '/api/jobs' ? metadata : report); return;
    }
    if (req.method !== 'GET') { send(405, { code: 'method_not_allowed' }); return; }
    if (req.url === '/api/usage') {
      state.usageRequests++;
      if (state.failUsageOnce) { state.failUsageOnce = false; send(503, { code: 'temporarily_unavailable' }, { 'Retry-After': '0' }); return; }
      send(200, { contract: 'wolf-developer-api-1', period: { scans: { limit: 10, used: state.scans, reserved: 0, available: 10 - state.scans },
        reports: { limit: 2, used: state.reports, reserved: 0, available: 2 - state.reports } }, blocked: false });
    } else if (req.url === `/api/jobs/${jobId}`) send(200, job);
    else if (req.url === '/api/report-options') send(200, { edition: 'synthetic-edition', legal_contexts: ['none'], languages: ['de', 'en'], formats: ['pdf'], confirmation: 'synthetic confirmation' });
    else if (req.url === '/api/reports?page=1') send(200, { data: [{ id: reportId, state: 'ready' }], page: 1 });
    else if (req.url === `/api/reports/${reportId}`) send(200, report);
    else if (req.url === `/api/reports/${reportId}/files/report.pdf`) { res.writeHead(200, { 'Content-Type': 'application/pdf' }); res.end(original); }
    else if (req.url === `/api/reports/${reportId}/contract`) { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end(contract); }
    else send(404, { code: 'not_found' });
  });
  return { server, state, job, original, contract };
}

class Rpc {
  constructor(entry, env) {
    this.child = spawn(process.execPath, [entry], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    Object.assign(this, { buffer: '', pending: new Map(), next: 1, stdout: '', stderr: '', violations: [] });
    this.child.stdout.setEncoding('utf8'); this.child.stderr.setEncoding('utf8');
    this.child.stdout.on('data', chunk => {
      this.stdout += chunk; this.buffer += chunk;
      for (let index = this.buffer.indexOf('\n'); index >= 0; index = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, index); this.buffer = this.buffer.slice(index + 1); this.receive(line);
      }
    });
    this.child.stderr.on('data', chunk => { this.stderr += chunk; });
    this.exit = new Promise(resolve => { this.child.on('exit', (code, signal) => resolve({ code, signal })); this.child.on('error', () => resolve({ code: -1 })); });
  }
  receive(line) {
    let message;
    try { message = JSON.parse(line); } catch { this.violations.push('stdout_not_json'); return; }
    if (message?.jsonrpc !== '2.0') { this.violations.push('stdout_not_jsonrpc'); return; }
    const waiter = this.pending.get(message.id);
    if (waiter && message.method === undefined) { clearTimeout(waiter.timer); this.pending.delete(message.id); waiter.resolve(message); }
  }
  request(method, params, timeout = 60_000) {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, timer: setTimeout(() => { this.pending.delete(id); reject(new Error(`rpc_timeout:${method}`)); }, timeout) });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }
  notify(method) { this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method })}\n`); }
  async call(name, args) { return (await this.request('tools/call', { name, arguments: args })).result; }
  async close() {
    this.child.stdin.end();
    const timer = setTimeout(() => this.child.kill('SIGTERM'), 5_000);
    const result = await this.exit; clearTimeout(timer); return result;
  }
}

async function exitOf(promise) {
  try { const { stdout, stderr } = await promise; return { code: 0, stdout, stderr }; }
  catch (error) { return { code: error.code, stdout: error.stdout ?? '', stderr: error.stderr ?? '' }; }
}

async function filesBelow(root, prefix = '') {
  const result = new Map();
  for (const entry of await fs.readdir(path.join(root, prefix), { withFileTypes: true })) {
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) { if (relative !== 'node_modules') for (const [key, value] of await filesBelow(root, relative)) result.set(key, value); }
    else result.set(relative, entry.isFile() ? sha256(await fs.readFile(path.join(root, relative))) : 'not_regular_file');
  }
  return result;
}

/** Runs all checks; returns a report without absolute local paths or credentials. */
/** installSpec installs that registry spec instead of the file (after publication);
 * tarball is then the registry tarball fetched with `npm pack <spec>` for comparison. */
export async function accept({ tarball, workdir, keep = false, npmCli, installSpec, npmEnv = {} }) {
  const bytes = await fs.readFile(tarball), archive = inspectTarball(bytes);
  const manifest = JSON.parse(archive.entries.find(entry => entry.path === 'package.json').data.toString('utf8'));
  const base = workdir ?? await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'wolf-mcp-acceptance-'));
  await fs.mkdir(base, { recursive: true, mode: 0o700 });
  if ((await fs.readdir(base)).length) throw new Error('workdir_not_empty');
  const checks = [], check = (id, ok, detail) => { checks.push({ id, ok: !!ok, ...(ok || detail === undefined ? {} : { detail }) }); };
  const token = `synthetic-acceptance-${randomBytes(12).toString('hex')}`;
  const { server, state, job, original, contract } = restFixture(token);
  const install = path.join(base, 'install'), originals = path.join(base, 'originals'), shared = path.join(base, 'shared');
  const sessions = [];
  try {
    await fs.mkdir(install, { mode: 0o700 }); await fs.mkdir(originals, { mode: 0o700 }); await fs.mkdir(shared, { mode: 0o755 });
    await fs.chmod(shared, 0o755);
    // npmCli selects a specific npm-cli.js (for example a customer's npm major) under this Node.
    const npm = (args, options = {}) => {
      const configured = { ...options, env: { ...process.env, ...options.env, ...npmEnv } };
      return npmCli ? run(process.execPath, [npmCli, ...args], configured) : run('npm', args, configured);
    };
    const npmVersion = (await npm(['--version'], { cwd: install })).stdout.trim();
    await npm(['install', '--prefix', install, '--registry', 'https://registry.npmjs.org/', '--ignore-scripts', '--no-audit', '--no-fund',
      '--save-exact', '--loglevel', 'error', installSpec ?? path.resolve(tarball)], { cwd: install, env: { ...process.env, npm_config_update_notifier: 'false' }, maxBuffer: 8 << 20 });
    const packageDir = path.join(install, 'node_modules', ...manifest.name.split('/'));
    const installedFiles = await filesBelow(packageDir);
    check('installed_files_equal_tarball', installedFiles.size === archive.entries.length
      && archive.entries.every(entry => installedFiles.get(entry.path) === entry.sha256));
    // The development lock belongs to the checked source, never to the customer
    // archive. A published shrinkwrap can install its development subtree in npm 11.
    const reference = JSON.parse(await fs.readFile(new URL('../package-lock.json', import.meta.url), 'utf8'));
    check('development_lock_not_published', !installedFiles.has('npm-shrinkwrap.json') && !installedFiles.has('package-lock.json'));
    const lock = JSON.parse(await fs.readFile(path.join(install, 'package-lock.json'), 'utf8'));
    const installedDependencies = [];
    for (const [location, entry] of Object.entries(reference.packages)) {
      if (!location) continue;
      const name = location.slice(location.lastIndexOf('node_modules/') + 'node_modules/'.length);
      const found = [path.posix.join('node_modules', manifest.name, location), location].find(candidate => lock.packages[candidate]);
      if (entry.dev) { check(`dev_dependency_absent:${name}`, !found); continue; }
      const actual = found && lock.packages[found];
      const onDisk = found && JSON.parse(await fs.readFile(path.join(install, found, 'package.json'), 'utf8')).version;
      // This compares today's actual resolution, not a promise that future
      // customer installs are permanently locked by the source lockfile.
      check(`dependency_matches_reference:${name}`, actual && actual.version === entry.version && actual.integrity === entry.integrity
        && actual.resolved === entry.resolved && onDisk === entry.version, { expected: entry.version, installed: actual?.version ?? null });
      if (actual) installedDependencies.push({ name, version: actual.version, integrity: actual.integrity, nested: found !== location });
    }
    const expectedRuntime = Object.entries(reference.packages).filter(([location, entry]) => location && !entry.dev)
      .map(([location]) => location.slice(location.lastIndexOf('node_modules/') + 'node_modules/'.length)).sort();
    const actualRuntime = Object.keys(lock.packages).filter(location => location && location !== `node_modules/${manifest.name}`)
      .map(location => location.slice(location.lastIndexOf('node_modules/') + 'node_modules/'.length)).sort();
    check('installed_dependency_inventory_matches_reference', JSON.stringify(actualRuntime) === JSON.stringify(expectedRuntime), actualRuntime);
    const binDir = path.join(install, 'node_modules', '.bin'), entry = {};
    for (const [command, file] of Object.entries(manifest.bin)) {
      const link = path.join(binDir, command), resolved = await fs.realpath(link).catch(() => null);
      entry[command] = path.join(packageDir, file);
      const mode = resolved ? (await fs.stat(resolved)).mode : 0;
      check(`bin_linked:${command}`, resolved === await fs.realpath(entry[command]) && (mode & 0o111) === 0o111);
    }
    const exportsProbe = `const m = await import(${JSON.stringify(manifest.name)}); const c = await import(${JSON.stringify(`${manifest.name}/ci`)}); let deep = 'resolved';
      try { await import(${JSON.stringify(`${manifest.name}/src/files.mjs`)}); } catch (error) { deep = error.code; }
      process.stdout.write(JSON.stringify({ client: typeof m.WolfClient, configuration: typeof m.configuration, runCi: typeof c.runCi, deep }));`;
    const exported = JSON.parse((await run(process.execPath, ['--input-type=module', '-e', exportsProbe], { cwd: install })).stdout);
    check('exports_resolve', exported.client === 'function' && exported.configuration === 'function' && exported.runCi === 'function'
      && exported.deep === 'ERR_PACKAGE_PATH_NOT_EXPORTED', exported);

    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`, mcpEntry = entry['wolf-agents-mcp'];
    const env = { PATH: process.env.PATH, WOLF_AGENTS_API_ORIGIN: origin, WOLF_AGENTS_LAB_MODE: '1', WOLF_AGENTS_API_KEY: token, WOLF_AGENTS_DOWNLOAD_DIR: originals };
    const open = async (environment = env) => {
      const rpc = new Rpc(mcpEntry, environment); sessions.push(rpc);
      const init = await rpc.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'wolf-agents-acceptance', version: '1.0.0' } });
      rpc.notify('notifications/initialized'); return { rpc, init };
    };
    const { rpc, init } = await open();
    check('mcp_initialize', init.result?.serverInfo?.name === 'wolf-agents' && init.result.serverInfo.version === manifest.version
      && init.result.capabilities?.tools && typeof init.result.protocolVersion === 'string', init.result?.serverInfo);
    const listed = (await rpc.request('tools/list', {})).result?.tools ?? [];
    check('mcp_tools_listed', listed.length === Object.keys(tools).length && listed.every(tool => tool.name in tools
      && tool.inputSchema?.type === 'object' && tool.outputSchema?.type === 'object' && tool.annotations?.readOnlyHint === tools[tool.name]),
    listed.map(tool => tool.name));
    const usage = await rpc.call('usage_get', {});
    check('read_tool_usage_after_retry', usage?.structuredContent?.outcome === 'ok' && state.usageRequests === 2 && !usage.isError);
    const status = await rpc.call('scan_status', { job_id: jobId });
    check('read_tool_scan_status', status?.structuredContent?.data?.measurement?.complete_for_gate === true);
    const scan = { request_key: 'acceptance-scan-0001', kind: 'api', target, fresh: true, wait_seconds: 0 };
    const started = await rpc.call('scan_start', scan), replayed = await rpc.call('scan_start', scan);
    check('scan_replay_same_key_once', started?.structuredContent?.data?.job_id === jobId && replayed?.structuredContent?.data?.job_id === jobId && state.scans === 1);
    const conflict = await rpc.call('scan_start', { ...scan, target: 'https://other.example.test/' });
    check('scan_changed_selection_conflict', conflict?.isError === true && conflict.structuredContent?.error?.code === 'idempotency_conflict' && state.scans === 1);
    check('report_options_read', (await rpc.call('report_options', {}))?.structuredContent?.outcome === 'ok');
    const unconfirmed = await rpc.call('studio_report_redeem', { request_key: 'acceptance-report-0001', job_id: jobId, legal_context: 'none', edition: 'synthetic-edition', confirm_selection: false });
    check('report_requires_confirmation', unconfirmed?.isError === true && state.reports === 0);
    const redeem = { request_key: 'acceptance-report-0001', job_id: jobId, legal_context: 'none', edition: 'synthetic-edition', confirm_selection: true, wait_seconds: 0 };
    check('report_redeemed_once', (await rpc.call('studio_report_redeem', redeem))?.structuredContent?.data?.id === reportId && state.reports === 1);
    check('report_status_read', (await rpc.call('report_status', { report_id: reportId }))?.structuredContent?.data?.state === 'ready');
    check('reports_list_read', (await rpc.call('reports_list', {}))?.structuredContent?.outcome === 'ok');
    const download = await rpc.call('report_download', { report_id: reportId, filename: 'report.pdf', save_as: 'report.pdf' });
    const saved = await fs.readFile(path.join(originals, 'report.pdf')).catch(() => null), savedMode = saved && (await fs.stat(path.join(originals, 'report.pdf'))).mode & 0o777;
    check('download_original_verified_private', download?.structuredContent?.data?.file?.sha256 === sha256(original) && saved?.equals(original) && savedMode === 0o600, { mode: savedMode?.toString(8) });
    const again = await rpc.call('report_download', { report_id: reportId, filename: 'report.pdf', save_as: 'report.pdf' });
    check('download_never_overwrites', again?.structuredContent?.error?.code === 'download_exists');
    check('download_contract', (await rpc.call('report_download', { report_id: reportId, contract: true, save_as: 'contract.txt' }))?.structuredContent?.data?.file?.sha256 === sha256(contract));
    const escape = await rpc.call('report_download', { report_id: reportId, filename: 'report.pdf', save_as: '../escape.pdf' });
    check('download_rejects_path', escape?.isError === true && !(await fs.stat(path.join(base, 'escape.pdf')).catch(() => null)));
    const rawSaved = await rpc.call('scan_raw_download', { job_id: jobId, save_as: 'raw.json' });
    check('raw_download_digest', rawSaved?.structuredContent?.data?.file?.sha256 === job.result.digest);
    check('no_partial_files_left', (await fs.readdir(originals)).every(name => !name.endsWith('.partial')));
    await rpc.close();

    const restarted = await open();
    await restarted.rpc.call('studio_report_redeem', redeem); await restarted.rpc.call('scan_start', scan);
    check('replay_after_restart_no_new_charge', state.scans === 1 && state.reports === 1);
    await restarted.rpc.close();
    const sharedSession = await open({ ...env, WOLF_AGENTS_DOWNLOAD_DIR: shared });
    const sharedResult = await sharedSession.rpc.call('scan_raw_download', { job_id: jobId, save_as: 'raw.json' });
    check('download_directory_must_be_private', sharedResult?.structuredContent?.error?.code === 'download_directory_private_required');
    await sharedSession.rpc.close();
    const wrong = await open({ ...env, WOLF_AGENTS_API_KEY: `${token}-revoked` });
    const denied = await wrong.rpc.call('usage_get', {});
    check('authentication_error_structured', denied?.isError === true && denied.structuredContent?.error?.status === 401 && denied.structuredContent.error.code === 'unauthenticated');
    await wrong.rpc.close();
    check('stdout_is_protocol_only', sessions.every(session => session.violations.length === 0 && session.buffer === ''));
    check('stderr_empty_during_sessions', sessions.every(session => session.stderr === ''));

    for (const [id, change, code] of [['missing_key', { WOLF_AGENTS_API_KEY: undefined }, 'configuration_key_required'],
      ['plain_http_without_lab', { WOLF_AGENTS_LAB_MODE: undefined }, 'configuration_origin_invalid'],
      ['tls_verification_disabled', { NODE_TLS_REJECT_UNAUTHORIZED: '0' }, 'configuration_tls_verification_required']]) {
      const environment = Object.fromEntries(Object.entries({ ...env, ...change }).filter(([, value]) => value !== undefined));
      const result = await exitOf(run(process.execPath, [mcpEntry], { env: environment, timeout: 15_000 }));
      check(`mcp_configuration_error:${id}`, result.code === 1 && result.stdout === '' && result.stderr === `wolf-agents-mcp: ${code}\n`, { code: result.code });
    }

    const ciEnv = { PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH}`, WOLF_AGENTS_API_ORIGIN: origin, WOLF_AGENTS_LAB_MODE: '1',
      WOLF_AGENTS_API_KEY: token, WOLF_AGENTS_KIND: 'api', WOLF_AGENTS_TARGET: target };
    const ci = async change => {
      const environment = Object.fromEntries(Object.entries({ ...ciEnv, ...change }).filter(([, value]) => value !== undefined));
      const result = await exitOf(run(path.join(binDir, 'wolf-agents-ci'), [], { env: environment, timeout: 60_000 }));
      return { ...result, lines: result.stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) };
    };
    const first = await ci({ WOLF_AGENTS_RUN_ID: 'acceptance-run-0001' }), second = await ci({ WOLF_AGENTS_RUN_ID: 'acceptance-run-0001' });
    check('ci_pass_exit_0', first.code === 0 && first.lines[0]?.event === 'request_prepared' && /^[a-f0-9]{64}$/u.test(first.lines[0].request_key)
      && first.lines[1]?.gate?.passed === true, { code: first.code });
    check('ci_rerun_same_key_no_new_scan', second.code === 0 && second.lines[0]?.request_key === first.lines[0]?.request_key && state.scans === 2);
    const gate = await ci({ WOLF_AGENTS_RUN_ID: 'acceptance-run-0002', WOLF_AGENTS_MIN_SCORE: '101' });
    check('ci_gate_failure_exit_1', gate.code === 1 && gate.lines[1]?.gate?.reason === 'below_threshold', { code: gate.code });
    state.failPosts = true;
    const scansBefore = state.scans, unclear = await ci({ WOLF_AGENTS_RUN_ID: 'acceptance-run-0003', WOLF_AGENTS_BUDGET_SECONDS: '2' });
    state.failPosts = false;
    check('ci_unclear_exit_2_keeps_key', unclear.code === 2 && unclear.lines[1]?.outcome === 'open' && unclear.lines[1]?.error?.uncertain === true
      && unclear.lines[1].request_key === unclear.lines[0]?.request_key && state.scans === scansBefore, { code: unclear.code });
    const missing = await ci({ WOLF_AGENTS_RUN_ID: undefined });
    check('ci_configuration_error_exit_1', missing.code === 1 && missing.lines[0]?.outcome === 'error' && missing.lines[0]?.error?.code === 'logical_run_id_required', { code: missing.code });
    const outputs = [...sessions.flatMap(session => [session.stdout, session.stderr]), ...[first, second, gate, unclear, missing].flatMap(result => [result.stdout, result.stderr])];
    check('credential_never_echoed', outputs.every(text => !text.includes(token)));
    return { schema: 'wolf-agents-mcp-acceptance-1', ok: checks.every(item => item.ok), node: process.version, npm: npmVersion,
      platform: `${process.platform}-${process.arch}`, install_source: installSpec ? 'registry_spec' : 'tarball_file', package: { name: manifest.name, version: manifest.version, private: manifest.private === true, license: manifest.license },
      tarball: { bytes: archive.tgz.bytes, sha256: archive.tgz.sha256, integrity: archive.tgz.integrity, tar_sha256: archive.tar.sha256 },
      installed_dependencies: installedDependencies, fixture: { scans: state.scans, reports: state.reports, http_requests: state.requests }, checks };
  } finally {
    for (const session of sessions) if (session.child.exitCode === null && session.child.signalCode === null) session.child.kill('SIGKILL');
    server.closeAllConnections?.(); server.close();
    if (!keep) await fs.rm(base, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2), option = name => { const index = args.indexOf(`--${name}`); return index >= 0 ? args[index + 1] : undefined; };
  try {
    if (!option('tarball')) throw new Error('usage: acceptance.mjs --tarball <file.tgz> [--install-spec <name@version>] [--workdir <empty dir>] [--keep 1] [--report <file>] [--npm-cli <npm-cli.js>]');
    const report = await accept({ tarball: option('tarball'), workdir: option('workdir'), keep: option('keep') === '1', npmCli: option('npm-cli'),
      installSpec: option('install-spec') });
    const text = `${JSON.stringify(report, null, 2)}\n`;
    if (option('report')) await fs.writeFile(option('report'), text, { flag: 'wx', mode: 0o644 });
    process.stdout.write(option('report') ? `${JSON.stringify({ ok: report.ok, failed: report.checks.filter(item => !item.ok).map(item => item.id) })}\n` : text);
    process.exitCode = report.ok ? 0 : 1;
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ ok: false, error: String(error?.code ?? error?.message ?? 'acceptance_failed').slice(0, 300) })}\n`);
    process.exitCode = 1;
  }
}
