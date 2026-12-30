import test from 'node:test';
import assert from 'node:assert/strict';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { sha256 } from '../src/files.mjs';
import { createServer } from '../src/server.mjs';
import { WolfClient } from '../src/client.mjs';
import { restFixture } from '../scripts/acceptance.mjs';

const exec = promisify(execFile);
const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const jobId = '3bedee90-60c5-4648-84cc-7ecbcbe29b56', reportId = '59c7fe8e-393c-4c28-9694-553c9c718d5b';
const foreignId = 'acb76b1d-8896-47e3-a3f3-18b69e906463';

async function localTools(t, fetchImpl) {
  const [caller, adapter] = InMemoryTransport.createLinkedPair();
  const config = { origin: 'https://portal.example.test', token: 'synthetic-only-token' };
  const server = createServer(config, new WolfClient(config, { fetchImpl, maxRetries: 0 }));
  const client = new Client({ name: 'local-tool-tests', version: '1.0.0' });
  t.after(async () => { await client.close(); await server.close(); });
  await server.connect(adapter);
  await client.connect(caller);
  return client;
}

test('report descriptions name the paid right and keep the technical redemption tool', async t => {
  const client = await localTools(t, () => assert.fail('reading tool names makes no request'));
  const { tools } = await client.listTools();
  const redeem = tools.find(tool => tool.name === 'studio_report_redeem');
  assert.ok(redeem);
  const oldName = /\bstudio[- ](?:report|buyer)\b/iu;
  assert.match(client.getInstructions(), /existing paid report right/iu);
  assert.equal(oldName.test(client.getInstructions()), false, 'instructions');
  for (const tool of tools) {
    assert.equal(oldName.test(tool.description), false, tool.name);
    assert.equal(oldName.test(JSON.stringify(tool.inputSchema)), false, tool.name + ' inputs');
  }
  assert.match(redeem.description, /existing paid report right/iu);
  assert.match(redeem.description, /no new scan, card charge or checkout/iu);
});

test('scan_start does not promise a late result while delivery is only a proposal', async t => {
  const client = await localTools(t, () => assert.fail('listing tools makes no request'));
  const { tools } = await client.listTools();
  const start = tools.find(tool => tool.name === 'scan_start');
  assert.match(start.description, /released jobs do not/iu);
  assert.doesNotMatch(start.description, /delivered_late|delivered late/iu);
  assert.match(start.description, /queue_message/u);
});

test('only the report file tool flags a possible retrieval consequence', async t => {
  const client = await localTools(t, () => assert.fail('listing tools makes no request'));
  const { tools } = await client.listTools();
  const byName = name => tools.find(tool => tool.name === name).annotations;
  assert.equal(byName('report_download').destructiveHint, true);
  for (const name of ['report_status', 'reports_list', 'scan_raw_download'])
    assert.equal(byName(name).destructiveHint, false);
});

test('both MCP output forms omit URL secrets on accepted, released and refused scans', async t => {
  const target = 'https://owned.example.test/check?hideQuery';
  let state = 'reserved';
  const client = await localTools(t, async (_, init) => {
    if (init.method === 'POST') assert.equal(JSON.parse(init.body).target, target);
    if (state === 'denied') return Response.json({ code: 'scope_missing', message: target }, { status: 403 });
    return Response.json({ id: jobId, target, kind: 'web', state, quota_state: state, error_code: null,
      cause: { code: 'blocked', text: { de: { message: 'https://hideUser:hidePass@second.test/path#hideFragment' } } } });
  });
  for (state of ['reserved', 'released', 'denied']) for (const name of ['scan_start', 'scan_status']) {
    const reply = await client.callTool({ name, arguments: name === 'scan_start'
      ? { request_key: 'scan-safe-001', kind: 'web', target } : { job_id: jobId } });
    assert.ok(!JSON.stringify(reply).includes('hide'), name);
    assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
    if (state === 'denied') assert.equal(reply.structuredContent.error.code, 'scope_missing');
    else assert.equal(reply.structuredContent.data.target, 'https://owned.example.test/check');
  }
});

test('waiting scans keep the public retry details and clean both MCP outputs, including nested fields', async t => {
  const target = 'https://example.test/plan?hideQuery=x#hideFragment', retry = '2031-02-20T14:00:20.000000Z';
  const client = await localTools(t, async (_, init) => {
    if (init.method === 'POST') assert.equal(JSON.parse(init.body).target, target);
    return Response.json({ id: jobId, target, kind: 'web', state: 'reserved', quota_state: 'reserved',
      queue_ticket: 99, queue_state: 'retrying', queue_position: 3, estimated_wait_minutes: 4, retry_at: retry, queue_message: 'hideRemote',
      cause: { code: 'blocked', text: { en: { message: 'Nested ' + target } } } });
  });
  for (const locale of ['de', 'en']) for (const name of ['scan_start', 'scan_status']) {
    const reply = await client.callTool({ name, arguments: name === 'scan_start'
      ? { request_key: 'scan-fixture', kind: 'web', target, locale } : { job_id: jobId, locale } });
    assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
    assert.ok(!JSON.stringify(reply).includes('hide'));
    const { data } = reply.structuredContent;
    assert.equal(data.retry_at, retry);
    assert.equal(data.queue_position, 3);
    assert.equal(data.estimated_wait_minutes, 4);
    assert.ok(data.queue_message.includes(locale === 'de' ? 'ungefähr 4 Minuten' : 'approximately 4 minutes'));
    assert.equal(data.queue_state, 'retrying');
    assert.equal(data.queue_ticket, undefined);
    assert.ok(data.queue_message.includes(locale === 'de' ? 'Platz 3' : 'Queue position 3'));
  }
});

test('scan_status hides invalid wait estimates in text and structured data', async t => {
  const client = await localTools(t, async () => Response.json({ id: jobId, kind: 'web', state: 'reserved',
    quota_state: 'reserved', queue_state: 'waiting', queue_position: 2, estimated_wait_minutes: { en: 'hideRemote' } }));
  const reply = await client.callTool({ name: 'scan_status', arguments: { job_id: jobId } });
  assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
  assert.equal(reply.structuredContent.data.queue_position, 2);
  assert.doesNotMatch(JSON.stringify(reply), /estimated_wait_minutes|hideRemote|approximately/);
});

test('scan_status never presents a waiting, running or held check as finished', async t => {
  let state;
  const client = await localTools(t, async (_, init) => {
    assert.equal(init.method, 'GET');
    return Response.json({ id: jobId, kind: 'web', ...state });
  });
  for (state of [{ state: 'reserved' }, { state: 'recovery_held' },
    { state: 'reserved', queue_state: 'waiting', queue_position: 20 }, { state: 'reserved', queue_state: 'running' }]) {
    const reply = await client.callTool({ name: 'scan_status', arguments: { job_id: jobId, locale: 'de' } });
    const value = reply.structuredContent;
    assert.equal(value.outcome, 'open');
    assert.equal(value.data.job_id, jobId);
    assert.ok(value.data.poll_after_seconds >= 5);
    assert.match(value.data.queue_message ?? value.data.status_message, /scan_status.*nicht neu/i);
    assert.equal(value.data.measurement.complete_for_gate, false);
  }
});

test('a sender address allows four full lines and preserves the exact draft input on replay', async t => {
  const seen = [];
  const client = await localTools(t, async (_, init) => {
    seen.push(JSON.parse(init.body).address);
    return Response.json({ sender: 'Synthetic' }, { status: 201 });
  });
  const draft = address => client.callTool({ name: 'report_presentation_prepare', arguments: {
    request_key: 'synthetic-draft-0001', name: 'Synthetic', content_kind: 'company', rights_confirmed: true, address,
  } });
  const lines = Array(4).fill('X'.repeat(60));
  const accepted = [lines.join('\n'), lines.join('\r\n'), 'X\n\n\nX\r\n \r\nX\n\nX'];
  for (const address of accepted) {
    assert.equal((await draft(address)).structuredContent?.outcome, 'ok');
    assert.equal(seen.at(-1), address);
  }
  for (const address of ['X'.repeat(61), Array(5).fill('X').join('\n')]) assert.equal((await draft(address)).isError, true);
  assert.equal(seen.length, accepted.length);
});

test('sender address bounds the raw input and preserves padding, Unicode and CRLF', async t => {
  const sent = [];
  const client = await localTools(t, async (_, init) => {
    sent.push(JSON.parse(init.body).address);
    return Response.json({ sender: 'Synthetic' }, { status: 201 });
  });
  const draft = address => client.callTool({ name: 'report_presentation_prepare', arguments: {
    request_key: 'synthetic-bounded-address', name: 'Synthetic', content_kind: 'company', rights_confirmed: true, address,
  } });
  const full = Array(4).fill('𐐀'.repeat(60)).join('\r\n'), padded = 'A'.padEnd(1000);
  for (const address of [full, padded]) assert.equal((await draft(address)).structuredContent?.outcome, 'ok');
  for (const address of [padded + ' ', '𐐀' + full, ' '.repeat(100_000) + 'A'])
    assert.equal((await draft(address)).isError, true);
  assert.deepEqual(sent, [full, padded]);
});

test('processing offers carry up to eight onward schedules with their locations and contract fields', async t => {
  const { whiteLabel: { facts } } = restFixture('synthetic-only-token');
  const copy = 'Synthetic transport fixture only';
  const recipient = facts.onward[0];
  facts.onward = Array.from({ length: 8 }, (_, i) => ({
    ...recipient, party: 'Synthetic processor ' + i, role: 'processor', controller: facts.controller, instruction: facts.instruction,
    locations: ['DE', 'AT', 'IT', 'FR', 'ES', 'PT', 'BE', 'NL'],
    contract: { locale: 'en', copy, sha256: sha256(copy), effective_date: '2026-10-17', reference: 'Synthetic reference',
      first_signer: 'Synthetic first', second_signer: 'Synthetic second', signature_evidence: copy, confirmed: true },
  }));
  const sent = [];
  const client = await localTools(t, async (_, init) => {
    sent.push(JSON.parse(init.body).facts);
    return Response.json({ accepted: false }, { status: 201 });
  });
  const offer = () => client.callTool({ name: 'report_processing_offer', arguments: { request_key: 'test-onward-1', facts } });
  assert.equal((await offer()).structuredContent?.outcome, 'ok');
  assert.deepEqual(sent, [facts]);
  facts.onward.push(recipient);
  assert.equal((await offer()).isError, true);
  assert.equal(sent.length, 1);
});

test('a completed scan replay includes the result, and a pending read retains its job ID and request key', async t => {
  const { job } = restFixture('synthetic-only-token');
  const { result, ...metadata } = job;
  let busy = false, reads = 0;
  const client = await localTools(t, async (url, init) => {
    if (init.method === 'POST') return Response.json(metadata, { status: 202 });
    assert.equal(url.pathname, `/api/jobs/${job.id}`);
    reads++;
    return busy ? Response.json({ code: 'rate_limited' }, { status: 429 }) : Response.json(job);
  });
  const args = { kind: job.kind, target: job.target, request_key: 'scan-replay-001', fresh: false };
  const start = () => client.callTool({ name: 'scan_start', arguments: args }).then(response => response.structuredContent);
  const first = await start();
  assert.equal(first.data.measurement.digest, result.digest);
  assert.equal(first.data.assessment.score, 90);
  busy = true;
  const pending = await start();
  assert.equal(pending.outcome, 'open');
  assert.equal(pending.data.job_id, job.id);
  assert.equal(pending.request_key, args.request_key);
  assert.equal(pending.error.code, 'rate_limited');
  assert.equal(pending.data.last_known, true);
  assert.match(pending.error.message, /read.*scan_status.*do not start/i);
  assert.equal(reads, 2);
});

test('scan_start explains a refused place without claiming a pending check in either language', async t => {
  for (const [code, status] of [['scan_capacity', 429], ['measurement_unavailable', 503], ['free_checks_busy', 429]]) {
    const client = await localTools(t, () => Response.json({ code, message: 'not trusted' }, { status, headers: { 'Retry-After': '10' } }));
    for (const locale of ['de', 'en']) {
      const { structuredContent: value } = await client.callTool({ name: 'scan_start', arguments: {
        request_key: 'wave-refusal', kind: 'web', target: 'https://owned.example.test/', locale,
      } });
      assert.equal(value.outcome, 'open');
      assert.equal(value.data, undefined);
      assert.equal(value.error.code, code);
      assert.equal(value.error.temporary, true);
      assert.equal(value.error.uncertain, false);
      assert.equal(value.error.retry_after_seconds, 10);
      assert.match(value.error.message, locale === 'de' ? /kein neuer Check.*10 Sekunden.*derselben/i : /no new check.*10 seconds.*same/i);
      assert.doesNotMatch(value.error.message, /not trusted/);
      assert.match(value.error.message, locale === 'de'
        ? /zählt nicht zum Verbrauch und nicht als kostenloser Versuch/u
        : /does not count towards your quota and does not count as a free attempt/u);
      if (code === 'free_checks_busy') {
        assert.match(value.error.message, locale === 'de' ? /kostenlos.*zählt nicht/ : /free check.*does not count/);
        assert.doesNotMatch(value.error.message, /Tageskontingent|daily allowance/);
      }
    }
  }
});

test('scan_start passes the DKIM selectors of an e-mail check on', async t => {
  const { job } = restFixture('synthetic-only-token');
  const { result, ...metadata } = job, sent = [];
  const client = await localTools(t, async (url, init) => {
    if (init.method === 'POST') sent.push(JSON.parse(init.body));
    return Response.json({ ...metadata, kind: 'email', target: 'owned.example.test', state: 'released' }, { status: 202 });
  });
  await client.callTool({ name: 'scan_start', arguments: { kind: 'email', target: 'owned.example.test', request_key: 'scan-dkim-001', dkim_selectors: ['s1-own'] } });
  assert.deepEqual(sent.map(body => body.dkim_selectors), [['s1-own']]);
});

test('a refused DKIM selector is a clear error that needs no repetition', async t => {
  let calls = 0;
  const client = await localTools(t, async () => { calls += 1; return Response.json({ code: 'invalid_dkim_selectors', message: 'platform text' }, { status: 422 }); });
  const args = { kind: 'email', target: 'owned.example.test', request_key: 'scan-dkim-002', dkim_selectors: ['DKIM-Signature: v=1; d=owned.example.test; s=s1-own; b=AbC'] };
  const { isError, structuredContent } = await client.callTool({ name: 'scan_start', arguments: args });
  assert.equal(isError, true);
  assert.deepEqual(structuredContent, { outcome: 'error', request_key: args.request_key, error: { code: 'invalid_dkim_selectors', status: 422, temporary: false, uncertain: false } });
  assert.equal(calls, 1);
});

test('after redemption a missing read scope is a warning on the successful reservation', async t => {
  const calls = [];
  const client = await localTools(t, async (url, init) => {
    calls.push([init.method, url.pathname]);
    return init.method === 'POST'
      ? Response.json({ id: reportId, state: 'reserved', quota_state: 'reserved' }, { status: 202 })
      : Response.json({ code: 'scope_missing' }, { status: 403 });
  });
  const args = { request_key: 'report-scope-001', job_id: jobId, legal_context: 'none', edition: 'test',
    confirm_selection: true, wait_seconds: 4 };
  const response = await client.callTool({ name: 'studio_report_redeem', arguments: args });
  const reply = response.structuredContent;
  assert.equal(reply.outcome, 'ok');
  assert.ok(!response.isError);
  assert.equal(reply.error, undefined);
  assert.equal(reply.warning.code, 'scope_missing');
  assert.equal(reply.warning.status, 403);
  assert.equal(reply.warning.required_scope, 'reports');
  assert.match(reply.warning.message, /report_status.*reports/u);
  assert.match(reply.warning.message, /do not redeem again/iu);
  assert.equal(reply.data?.id, reportId);
  assert.equal(reply.data.state, 'reserved');
  assert.equal(reply.data.quota_state, 'reserved');
  assert.equal(reply.request_key, args.request_key);
  assert.deepEqual(JSON.parse(response.content[0].text), reply);
  assert.deepEqual(calls, [['POST', '/api/reports'], ['GET', '/api/reports/' + reportId]]);
});

test('a refused redemption or unrelated read denial remains an error', async t => {
  for (const accept of [false, true]) {
    const client = await localTools(t, async (_, init) => {
      if (init.method === 'POST' && accept)
        return Response.json({ id: reportId, state: 'reserved', quota_state: 'reserved' }, { status: 202 });
      return Response.json({ code: accept ? 'email_unverified' : 'scope_missing' }, { status: 403 });
    });
    const response = await client.callTool({ name: 'studio_report_redeem', arguments: {
      request_key: 'report-denied-' + accept, job_id: jobId, legal_context: 'none', edition: 'test',
      confirm_selection: true, wait_seconds: 4,
    } });
    assert.equal(response.isError, true);
    assert.equal(response.structuredContent.outcome, 'error');
    assert.equal(response.structuredContent.warning, undefined);
    assert.equal(response.structuredContent.error.code, accept ? 'email_unverified' : 'scope_missing');
    assert.equal(response.structuredContent.data?.id, accept ? reportId : undefined);
  }
});

test('packed npm installation serves real SDK stdio calls, schemas, restart and cross-protocol replay (mock REST)', async t => {
  const temp = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'wolf-mcp-packed-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const packed = JSON.parse((await exec('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', temp], { cwd: packageRoot })).stdout)[0];
  assert.ok(packed.files.every(file => !['npm-shrinkwrap.json', 'package-lock.json'].includes(file.path)));
  assert.ok(packed.files.every(file => !file.path.startsWith('test/') && !file.path.includes('.env')));
  await exec('npm', ['install', '--prefix', temp, '--ignore-scripts', '--no-audit', '--no-fund', path.join(temp, packed.filename)]);
  const entry = path.join(temp, 'node_modules/@wolf-agents/mcp/bin/mcp.mjs');
  const output = path.join(temp, 'originals'); await fs.mkdir(output, { mode: 0o700 });
  const token = 'synthetic-packed-protocol-token';
  const { server, state, job, original, whiteLabel } = restFixture(token);
  state.failUsageOnce = false;
  const raw = job.result.json;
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
  for (const name of ['report_presentation_prepare', 'report_processing_offer', 'report_processing_accept', 'report_processing_rebind']) {
    const tool = tools.find(tool => tool.name === name);
    assert.ok(tool, name); assert.equal(tool.annotations.readOnlyHint, false);
  }
  assert.ok(tools.every(tool => tool.inputSchema.type === 'object' && tool.outputSchema.type === 'object'));
  assert.equal(tools.find(tool => tool.name === 'studio_report_redeem').annotations.readOnlyHint, false);
  assert.equal(tools.find(tool => tool.name === 'scan_status').annotations.readOnlyHint, true);
  const invalid = await client.callTool({ name: 'studio_report_redeem', arguments: { request_key: 'invalid-001', job_id: jobId, legal_context: 'none', edition: 'test', confirm_selection: false } });
  assert.equal(invalid.isError, true); assert.equal(state.reports, 0);
  const scan = { request_key: 'shared-rest-mcp-scan-001', kind: 'api', target: 'https://owned.example.test/', fresh: true };
  await fetch(`${origin}/api/jobs`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': scan.request_key }, body: JSON.stringify({ kind: scan.kind, target: scan.target, fresh: scan.fresh }) });
  const start = await client.callTool({ name: 'scan_start', arguments: scan });
  assert.equal(start.structuredContent.data.job_id, jobId); assert.equal(state.scans, 1);
  const options = (await client.callTool({ name: 'report_options', arguments: {} })).structuredContent.data;
  assert.deepEqual({mode:'default',revision:options.presentation.default.revision,digest:options.presentation.default.digest,licence_version:options.presentation.licence_version}, whiteLabel.defaultChoice);
  const create = { request_key: 'shared-rest-mcp-report-001', job_id: jobId, legal_context: 'none', edition: 'test', confirm_selection: true };
  assert.equal((await client.callTool({ name: 'studio_report_redeem', arguments: create })).structuredContent.data.id, reportId);
  assert.equal(Object.hasOwn(JSON.parse(state.posts.at(-1).body), 'presentation'), false);
  assert.equal(Object.hasOwn(JSON.parse(state.posts.at(-1).body), 'delivery'), false);
  await client.close(); client = await connect();
  await client.callTool({ name: 'studio_report_redeem', arguments: create });
  assert.equal(state.reports, 1);

  const delivery = { recipient:'buyer', ...options.delivery.buyer, locations:['DE'], confirmed:true };
  // The owner confirms the default template in the account. Without that, or for other countries, nothing is redeemed.
  state.confirmedLocations = null;
  assert.equal((await client.callTool({ name: 'report_options', arguments: {} })).structuredContent.data.presentation.default.confirmed, false);
  const unconfirmed = { ...create, request_key: 'unconfirmed-mcp-report-001', presentation: whiteLabel.defaultChoice };
  for (const body of [unconfirmed, { ...unconfirmed, request_key: 'unconfirmed-mcp-report-002', delivery }]) {
    const refused = await client.callTool({ name: 'studio_report_redeem', arguments: body });
    assert.equal(refused.structuredContent.error.code, 'presentation_confirmation_required');
    assert.equal(refused.structuredContent.error.temporary, false); assert.equal(refused.structuredContent.error.uncertain, false);
  }
  state.confirmedLocations = ['DE'];
  assert.equal(options.presentation.default.confirmed, true);
  const elsewhere = await client.callTool({ name: 'studio_report_redeem', arguments: { ...unconfirmed, request_key: 'elsewhere-mcp-report-001', delivery: { ...delivery, locations: ['AT'] } } });
  assert.equal(elsewhere.structuredContent.error.code, 'presentation_confirmation_required');
  const missingDelivery = await client.callTool({ name: 'studio_report_redeem', arguments: { ...create, request_key: 'missing-delivery-confirmation', presentation: whiteLabel.draft.presentation } });
  assert.equal(missingDelivery.structuredContent.error.code, 'delivery_confirmation_required'); assert.equal(state.reports, 1);
  const defaultRequest = { ...create, request_key: 'profile-mcp-report-001', presentation: whiteLabel.defaultChoice, delivery };
  state.failReportOnce = true;
  assert.equal((await client.callTool({ name: 'studio_report_redeem', arguments: defaultRequest })).structuredContent.data.id, reportId);
  const retries = state.posts.filter(post => post.key === defaultRequest.request_key);
  assert.equal(retries.length, 2); assert.equal(retries[0].body, retries[1].body);
  assert.deepEqual(JSON.parse(retries[0].body).presentation, whiteLabel.defaultChoice);
  assert.deepEqual(JSON.parse(retries[0].body).delivery, delivery);
  const refreshed = (await client.callTool({ name: 'report_options', arguments: {} })).structuredContent.data;
  assert.equal(refreshed.presentation.default.revision, whiteLabel.changedDefaultChoice.revision);
  assert.equal(refreshed.presentation.default.digest,whiteLabel.changedDefaultChoice.digest);
  await client.close(); client = await connect();
  await client.callTool({ name: 'studio_report_redeem', arguments: defaultRequest });
  assert.equal(state.reports, 2);
  const changed = await client.callTool({ name: 'studio_report_redeem', arguments: { ...defaultRequest, presentation: whiteLabel.changedDefaultChoice } });
  assert.equal(changed.structuredContent.error.code, 'idempotency_conflict'); assert.equal(state.reports, 2);
  const beforeInvalid = state.posts.length;
  for (const presentation of [{ mode: 'default' }, { mode: 'draft', id: foreignId }, { mode: 'none' }, { mode: 'default', ...whiteLabel.defaultChoice, name: 'Override' }]) {
    assert.equal((await client.callTool({ name: 'studio_report_redeem', arguments: { ...create, presentation } })).isError, true);
  }
  assert.equal(state.posts.length, beforeInvalid);
  for (const invalidDelivery of [{...delivery,confirmed:false},{...delivery,party:''},{...delivery,locations:[]},{...delivery,legal_basis:'accepted'}]) {
    assert.equal((await client.callTool({name:'studio_report_redeem',arguments:{...defaultRequest,delivery:invalidDelivery}})).isError,true);
  }
  assert.equal(state.posts.length,beforeInvalid);

  const draftRequest = { request_key: 'private-mcp-draft-001', name: 'Synthetic Recipient', csv_name: 'Synthetic CSV Sender',
    content_kind: 'business', rights_confirmed: true };
  const withoutAgreement = await client.callTool({ name: 'report_presentation_prepare', arguments: draftRequest });
  assert.equal(withoutAgreement.structuredContent.error.code, 'processing_required'); assert.equal(state.drafts, 0);
  const beforeConsent = state.posts.length;
  for (const arguments_ of [{ ...draftRequest, rights_confirmed: false }, { ...draftRequest, logo: 'https://foreign.example.test/logo.png' }])
    assert.equal((await client.callTool({ name: 'report_presentation_prepare', arguments: arguments_ })).isError, true);
  assert.equal(state.posts.length, beforeConsent);

  const offerRequest = { request_key: 'processing-mcp-offer-001', facts: whiteLabel.facts, locale: 'de' };
  const onwardTemplate=await client.callTool({name:'report_onward_template',arguments:{facts:whiteLabel.facts,locale:'de'}});
  assert.equal(onwardTemplate.structuredContent.data.accepted,false);assert.equal(state.acceptances,0);
  assert.equal(JSON.parse(state.posts.at(-1).body).facts.onward[0].party,whiteLabel.facts.onward[0].party);
  const beforeOffer = state.posts.length;
  for (const facts of [{ ...whiteLabel.facts, authority: false }, { ...whiteLabel.facts, selected_module: 'invented' }])
    assert.equal((await client.callTool({ name: 'report_processing_offer', arguments: { ...offerRequest, facts } })).isError, true);
  assert.equal(state.posts.length, beforeOffer);
  const offered = await client.callTool({ name: 'report_processing_offer', arguments: offerRequest });
  assert.equal(offered.structuredContent.request_key, offerRequest.request_key);
  assert.deepEqual(offered.structuredContent.data.package, whiteLabel.offer.package);
  assert.equal(offered.structuredContent.data.accepted, false); assert.equal(state.acceptances, 0);
  assert.deepEqual(JSON.parse(state.posts.at(-1).body), { facts: whiteLabel.facts, locale: 'de' });
  state.offerExpired = true;
  const beforeExpired = state.posts.length;
  const expired = await client.callTool({ name: 'report_processing_offer', arguments: offerRequest });
  assert.equal(expired.structuredContent.error.status, 410); assert.equal(expired.structuredContent.request_key, offerRequest.request_key);
  assert.equal(state.posts.length, beforeExpired + 1); assert.equal(state.offers, 1);
  state.offerExpired = false;
  const assent = { offer_id: offered.structuredContent.data.id, digest: offered.structuredContent.data.digest, accept: true };
  const beforeAssent = state.posts.length;
  for (const accept of [undefined, false, 'true'])
    assert.equal((await client.callTool({ name: 'report_processing_accept', arguments: { ...assent, accept } })).isError, true);
  assert.equal(state.posts.length, beforeAssent);
  const accepted = await client.callTool({ name: 'report_processing_accept', arguments: assent });
  assert.deepEqual(accepted.structuredContent.data, { processing: whiteLabel.processing, receipt: whiteLabel.receipt });
  await client.callTool({ name: 'report_processing_accept', arguments: assent });
  assert.equal(state.acceptances, 1);
  assert.equal((await client.callTool({ name: 'report_processing_offer', arguments: offerRequest })).structuredContent.data.accepted, true);
  assert.equal(state.offers, 1);
  const foreignOffer = await client.callTool({ name: 'report_processing_accept', arguments: { ...assent, offer_id: foreignId } });
  assert.equal(foreignOffer.structuredContent.error.status, 404);
  const wrongDigest = await client.callTool({ name: 'report_processing_accept', arguments: { ...assent, digest: '0'.repeat(64) } });
  assert.equal(wrongDigest.structuredContent.error.status, 422);
  assert.equal(state.scans, 1); assert.equal(state.reports, 2);

  const draft = await client.callTool({ name: 'report_presentation_prepare', arguments: { ...draftRequest, processing: accepted.structuredContent.data.processing } });
  assert.deepEqual(draft.structuredContent.data, whiteLabel.draft);
  assert.equal(draft.structuredContent.request_key, draftRequest.request_key);
  assert.deepEqual(JSON.parse(state.posts.at(-1).body), { name: draftRequest.name, csv_name: draftRequest.csv_name,
    content_kind: 'business', rights_confirmed: true, processing: whiteLabel.processing });
  const withDraft = { ...create, request_key: 'draft-mcp-report-001', presentation: draft.structuredContent.data.presentation, delivery };
  assert.equal((await client.callTool({ name: 'studio_report_redeem', arguments: withDraft })).structuredContent.data.id, reportId);
  assert.deepEqual(JSON.parse(state.posts.at(-1).body).presentation, whiteLabel.draft.presentation);
  // A confirmed default needs no delivery facts in the request.
  const confirmedDefault = { ...create, request_key: 'confirmed-mcp-report-001', presentation: whiteLabel.changedDefaultChoice };
  assert.equal((await client.callTool({ name: 'studio_report_redeem', arguments: confirmedDefault })).structuredContent.data.id, reportId);
  assert.equal(Object.hasOwn(JSON.parse(state.posts.at(-1).body), 'delivery'), false);
  const noIdentity = { ...create, request_key: 'none-mcp-report-001', presentation: { mode: 'none', licence_version: whiteLabel.licence } };
  assert.equal((await client.callTool({ name: 'studio_report_redeem', arguments: noIdentity })).structuredContent.data.id, reportId);
  assert.deepEqual(JSON.parse(state.posts.at(-1).body).presentation, noIdentity.presentation);
  const usage = await client.callTool({ name: 'usage_get', arguments: {} });
  assert.equal(usage.structuredContent.data.period.scans.used, 1); assert.equal(usage.structuredContent.data.period.reports.used, 5);
  const rawDownload = await client.callTool({ name: 'scan_raw_download', arguments: { job_id: jobId, save_as: 'raw.json' } });
  assert.equal(rawDownload.structuredContent.data.file.sha256, sha256(raw));
  const downloadArgs = { report_id: reportId, filename: 'report.pdf', save_as: 'report.pdf' };
  state.transferBlocked = true;
  const blocked = await client.callTool({ name: 'report_download', arguments: downloadArgs });
  assert.equal(blocked.structuredContent.error.code, 'presentation_transfer_unavailable');
  assert.equal(JSON.stringify(blocked).includes('private recipient details'), false);
  assert.equal(await fs.stat(path.join(output, 'report.pdf')).catch(() => null), null);
  const rebind = { report_id: reportId, processing: whiteLabel.processing, accept: true };
  const beforeRebind = state.posts.length;
  for (const accept of [undefined, false])
    assert.equal((await client.callTool({ name: 'report_processing_rebind', arguments: { ...rebind, accept } })).isError, true);
  assert.equal(state.posts.length, beforeRebind);
  const foreignRebind = await client.callTool({ name: 'report_processing_rebind', arguments: { ...rebind, report_id: foreignId } });
  assert.equal(foreignRebind.structuredContent.error.status, 404); assert.equal(state.transferBlocked, true);
  const quotaBeforeRebind = { scans: state.scans, reports: state.reports };
  assert.equal((await client.callTool({ name: 'report_processing_rebind', arguments: rebind })).structuredContent.outcome, 'ok');
  await client.callTool({ name: 'report_processing_rebind', arguments: rebind });
  assert.equal(state.bindings, 1); assert.deepEqual({ scans: state.scans, reports: state.reports }, quotaBeforeRebind);
  assert.equal((await client.callTool({ name: 'report_download', arguments: downloadArgs })).structuredContent.data.file.sha256, sha256(original));
  assert.deepEqual(await fs.readFile(path.join(output, 'report.pdf')), original);
  assert.equal((await client.callTool({ name: 'report_download', arguments: downloadArgs })).structuredContent.error.code, 'download_exists');
  const beforeForeignDownload = state.downloads;
  const foreignDownload = await client.callTool({ name: 'report_download', arguments: { ...downloadArgs, report_id: foreignId, save_as: 'foreign.pdf' } });
  assert.equal(foreignDownload.structuredContent.error.status, 404);
  for (const change of [{ filename: 'private.pdf' }, { variant_id: foreignId }]) {
    const unavailable = await client.callTool({ name: 'report_download', arguments: { ...downloadArgs, ...change, save_as: 'foreign.pdf' } });
    assert.equal(unavailable.structuredContent.error.code, 'original_unavailable');
  }
  assert.equal(state.downloads, beforeForeignDownload);
  assert.equal(await fs.stat(path.join(output, 'foreign.pdf')).catch(() => null), null);
  const ciEntry = path.join(temp, 'node_modules/@wolf-agents/mcp/bin/ci.mjs');
  const ciEnv = { PATH: process.env.PATH, WOLF_AGENTS_API_KEY: token, WOLF_AGENTS_API_ORIGIN: origin, WOLF_AGENTS_LAB_MODE: '1',
    WOLF_AGENTS_RUN_ID: 'synthetic-pipeline-948', WOLF_AGENTS_KIND: 'api', WOLF_AGENTS_TARGET: job.target };
  const firstCi = await exec(process.execPath, [ciEntry], { env: ciEnv });
  const secondCi = await exec(process.execPath, [ciEntry], { env: ciEnv });
  const ciResults = [firstCi, secondCi].map(value => value.stdout.trim().split('\n').map(line => JSON.parse(line)));
  assert.ok(ciResults.every(lines => lines[0].event === 'request_prepared' && lines[1].gate.passed));
  assert.equal(ciResults[0][0].request_key, ciResults[1][0].request_key); assert.equal(state.scans, 2);
  assert.ok(!firstCi.stdout.includes(token)); assert.ok(!firstCi.stderr.includes(token));
  // Closed report acceptance is a definite refusal: one request, no retry, not open.
  state.acceptanceClosed = true;
  const beforeClosed = { posts: state.posts.length, reports: state.reports };
  const closed = await client.callTool({ name: 'studio_report_redeem', arguments: { ...create, request_key: 'closed-acceptance-001' } });
  assert.equal(closed.isError, true);
  assert.deepEqual(closed.structuredContent, { outcome: 'error', request_key: 'closed-acceptance-001',
    error: { code: 'report_acceptance_closed', status: 503, temporary: false, uncertain: false } });
  assert.deepEqual({ posts: state.posts.length, reports: state.reports }, { posts: beforeClosed.posts + 1, reports: beforeClosed.reports });
  // An already accepted redemption is still answered under its own key.
  assert.equal((await client.callTool({ name: 'studio_report_redeem', arguments: create })).structuredContent.data.id, reportId);
  assert.equal(state.reports, beforeClosed.reports);
  state.acceptanceClosed = false;
  state.deny = true;
  const revoked = await client.callTool({ name: 'usage_get', arguments: {} }); assert.equal(revoked.isError, true);
  assert.equal(revoked.structuredContent.error.status, 401);
  assert.ok(!stderr.includes(token)); assert.equal(stderr, '');
});

test('ambiguous start and denied or interrupted reads give distinct instructions without a replacement key', async t => {
  let mode;
  const client = await localTools(t, async () => {
    if (mode === 'lost') throw new Error('hideBody');
    if (mode === 'bad') return Response.json({ state: 'reserved' }, { status: 202 });
    if (mode === 'busy') return Response.json({ code: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '72' } });
    return Response.json({ code: 'unauthenticated' }, { status: 401 });
  });
  for (const locale of ['de', 'en']) {
    for (mode of ['lost', 'bad']) {
      const reply = await client.callTool({ name: 'scan_start', arguments: {
        kind: 'web', target: 'https://example.test/', request_key: 'long-enough?hideTail', locale,
      } });
      assert.ok(!JSON.stringify(reply).includes('hide'));
      const value = reply.structuredContent;
      assert.equal(value.outcome, 'open');
      assert.equal(value.request_key, undefined); // A shortened echo could create a second job.
      assert.equal(value.error.uncertain, true);
      assert.match(value.error.message, locale === 'de' ? /unklar.*request_key/ : /unclear.*request_key/);
    }
    for (mode of ['lost', 'busy', 'denied']) {
      const { structuredContent: value } = await client.callTool({ name: 'scan_status', arguments: { job_id: jobId, locale } });
      assert.equal(value.data.job_id, jobId);
      assert.equal(value.data.state, undefined);
      assert.equal(value.outcome, mode === 'denied' ? 'error' : 'open');
      assert.match(value.error.message, locale === 'de' ? /Abruf.*nicht neu/i : /read.*do not start/i);
      if (mode === 'busy') assert.equal(value.data.poll_after_seconds, 72);
      if (mode === 'denied') assert.equal(value.data.poll_after_seconds, undefined);
    }
  }
});
