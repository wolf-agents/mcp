import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { sha256 } from '../src/files.mjs';

const exec = promisify(execFile);
const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const jobId = '3bedee90-60c5-4648-84cc-7ecbcbe29b56', reportId = '59c7fe8e-393c-4c28-9694-553c9c718d5b';

test('packed npm installation serves real SDK stdio calls, schemas, restart and cross-protocol replay (mock REST)', async t => {
  const temp = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'wolf-mcp-packed-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const packed = JSON.parse((await exec('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', temp], { cwd: packageRoot })).stdout)[0];
  assert.ok(packed.files.every(file => !['npm-shrinkwrap.json', 'package-lock.json'].includes(file.path)));
  assert.ok(packed.files.every(file => !file.path.startsWith('test/') && !file.path.includes('.env')));
  await exec('npm', ['install', '--prefix', temp, '--ignore-scripts', '--no-audit', '--no-fund', path.join(temp, packed.filename)]);
  const entry = path.join(temp, 'node_modules/@wolf-agents/mcp/bin/mcp.mjs');
  const output = path.join(temp, 'originals'); await fs.mkdir(output, { mode: 0o700 });
  const token = 'synthetic-packed-protocol-token'; let scans = 0, reports = 0, denied = false;
  const scanKeys = new Map(), reportKeys = new Map(); const original = Buffer.from('synthetic original bytes');
  const raw = JSON.stringify({ catalogVersion: '1.4', scanReliability: 'normal', score: { finalScore: 90 }, grade: { grade: 'A' }, allFindings: [],
    cors: { requestFailed: false }, rateLimit: { requestFailed: false }, serverInfo: { requestFailed: false },
    httpMethods: { requestFailed: false }, apiHeaders: { requestFailed: false }, errorHandling: { requestFailed: false } });
  const job = { id: jobId, state: 'complete', kind: 'api', target: 'https://owned.example.test/', quota_state: 'charged',
    result: { id: jobId, kind: 'api', target: 'https://owned.example.test/', json: raw, digest: sha256(raw),
      versions: { publicSource: 'synthetic', model: '1.4', catalog: '1.4' } } };
  const report = { id: reportId, state: 'ready', quota_state: 'charged', files: [{ name: 'report.pdf', bytes: original.length, sha256: sha256(original) }], variants: [] };
  const server = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, `Bearer ${token}`);
    if (denied) { res.writeHead(401, { 'Content-Type': 'application/json' }); res.end('{"code":"unauthenticated"}'); return; }
    let body = ''; for await (const chunk of req) body += chunk;
    const send = value => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); };
    if (req.method === 'POST') {
      const isReport = req.url === '/api/reports', keys = isReport ? reportKeys : scanKeys;
      const key = req.headers['idempotency-key'];
      if (keys.has(key) && keys.get(key) !== body) { res.statusCode = 409; send({ code: 'idempotency_conflict' }); return; }
      if (!keys.has(key)) { keys.set(key, body); if (isReport) reports++; else scans++; }
      res.statusCode = 202; send(isReport ? report : job); return;
    }
    if (req.url === '/api/usage') send({ contract: 'wolf-developer-api-1', period: { scans: { used: scans }, reports: { used: reports } } });
    else if (req.url === `/api/jobs/${jobId}`) send(job);
    else if (req.url === `/api/reports/${reportId}`) send(report);
    else if (req.url === `/api/reports/${reportId}/files/report.pdf`) res.end(original);
    else { res.statusCode = 404; send({ code: 'not_found' }); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let stderr = '';
  const connect = async () => {
    const transport = new StdioClientTransport({ command: process.execPath, args: [entry], stderr: 'pipe',
      env: { PATH: process.env.PATH, WOLF_AGENTS_API_KEY: token, WOLF_AGENTS_API_ORIGIN: origin, WOLF_AGENTS_LAB_MODE: '1', WOLF_AGENTS_DOWNLOAD_DIR: output } });
    transport.stderr?.on('data', data => { stderr += data; });
    const client = new Client({ name: 'wolf-package-acceptance', version: '1.0.0' });
    await client.connect(transport); t.after(() => client.close()); return client;
  };
  let client = await connect();
  const { tools } = await client.listTools();
  assert.equal(tools.length, 9);
  assert.ok(tools.every(tool => tool.inputSchema.type === 'object' && tool.outputSchema.type === 'object'));
  assert.equal(tools.find(tool => tool.name === 'studio_report_redeem').annotations.readOnlyHint, false);
  assert.equal(tools.find(tool => tool.name === 'scan_status').annotations.readOnlyHint, true);
  const invalid = await client.callTool({ name: 'studio_report_redeem', arguments: { request_key: 'invalid-001', job_id: jobId, legal_context: 'none', edition: 'test', confirm_selection: false } });
  assert.equal(invalid.isError, true); assert.equal(reports, 0);
  const scan = { request_key: 'shared-rest-mcp-scan-001', kind: 'api', target: 'https://owned.example.test/', fresh: true };
  await fetch(`${origin}/api/jobs`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': scan.request_key }, body: JSON.stringify({ kind: scan.kind, target: scan.target, fresh: scan.fresh }) });
  const start = await client.callTool({ name: 'scan_start', arguments: scan });
  assert.equal(start.structuredContent.data.job_id, jobId); assert.equal(scans, 1);
  const create = { request_key: 'shared-rest-mcp-report-001', job_id: jobId, legal_context: 'none', edition: 'test', confirm_selection: true };
  assert.equal((await client.callTool({ name: 'studio_report_redeem', arguments: create })).structuredContent.data.id, reportId);
  await client.close(); client = await connect();
  await client.callTool({ name: 'studio_report_redeem', arguments: create });
  assert.equal(reports, 1);
  const usage = await client.callTool({ name: 'usage_get', arguments: {} });
  assert.equal(usage.structuredContent.data.period.scans.used, 1); assert.equal(usage.structuredContent.data.period.reports.used, 1);
  const rawDownload = await client.callTool({ name: 'scan_raw_download', arguments: { job_id: jobId, save_as: 'raw.json' } });
  assert.equal(rawDownload.structuredContent.data.file.sha256, sha256(raw));
  const downloadArgs = { report_id: reportId, filename: 'report.pdf', save_as: 'report.pdf' };
  assert.equal((await client.callTool({ name: 'report_download', arguments: downloadArgs })).structuredContent.data.file.sha256, sha256(original));
  assert.equal((await client.callTool({ name: 'report_download', arguments: downloadArgs })).structuredContent.error.code, 'download_exists');
  const ciEntry = path.join(temp, 'node_modules/@wolf-agents/mcp/bin/ci.mjs');
  const ciEnv = { PATH: process.env.PATH, WOLF_AGENTS_API_KEY: token, WOLF_AGENTS_API_ORIGIN: origin, WOLF_AGENTS_LAB_MODE: '1',
    WOLF_AGENTS_RUN_ID: 'synthetic-pipeline-948', WOLF_AGENTS_KIND: 'api', WOLF_AGENTS_TARGET: job.target };
  const firstCi = await exec(process.execPath, [ciEntry], { env: ciEnv });
  const secondCi = await exec(process.execPath, [ciEntry], { env: ciEnv });
  const ciResults = [firstCi, secondCi].map(value => value.stdout.trim().split('\n').map(line => JSON.parse(line)));
  assert.ok(ciResults.every(lines => lines[0].event === 'request_prepared' && lines[1].gate.passed));
  assert.equal(ciResults[0][0].request_key, ciResults[1][0].request_key); assert.equal(scans, 2);
  assert.ok(!firstCi.stdout.includes(token)); assert.ok(!firstCi.stderr.includes(token));
  denied = true;
  const revoked = await client.callTool({ name: 'usage_get', arguments: {} }); assert.equal(revoked.isError, true);
  assert.equal(revoked.structuredContent.error.status, 401);
  assert.ok(!stderr.includes(token)); assert.equal(stderr, '');
});
