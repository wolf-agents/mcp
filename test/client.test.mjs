import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { WolfClient, WolfError, publicError } from '../src/client.mjs';
import { configuration } from '../src/config.mjs';
import { runCi, ciIdentity, cli } from '../src/ci.mjs';
import { answerJob, summarizeJob } from '../src/summary.mjs';

const config = { origin: 'https://portal.example.test', token: 'synthetic-secret-key-only' };
const id = '7f994a7e-c43b-47cf-83ef-551e046c4c90';
const args = { request_key: 'same-logical-request-001', kind: 'web', target: 'https://owned.example.test/', fresh: true };
const json = (value, init) => new Response(JSON.stringify(value), { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });

test('npm and both supported Node lines agree down to the security patch', async () => {
  const { supportsNode } = await import('../src/config.mjs');
  for (const file of ['package.json', 'package-lock.json']) {
    const data = JSON.parse(await readFile(new URL('../' + file, import.meta.url), 'utf8'));
    assert.equal((data.packages?.[''] ?? data).engines.node, '>=24.24.0 <25 || >=26.15.1 <27');
  }
  for (const version of ['24.24.0', '24.24.1', '24.25.0', '26.15.1', '26.15.12', '26.16.0'])
    assert.equal(supportsNode(version), true, version);
  for (const version of ['22.23.5', '24.0.0', '24.23.99', '25.1.0', '26.0.0', '26.14.99', '26.15.0', '27.0.0',
    '24.24.0-rc.1', '26.15.1-rc.1', '26.15', '26.015.1', 'v26.15.1', '26.15.1x', ''])
    assert.equal(supportsNode(version), false, version);
});

test('unsafe Node is refused before configuration, setup, stdin, SDK or CI can use customer data', () => {
  for (const [file, args, version] of [
    ['bin/mcp.mjs', [], '26.15.0'], ['bin/mcp.mjs', ['setup', '--bad-option'], '24.23.99'],
    ['bin/ci.mjs', [], '26.15.0'], ['examples/sdk-probe.mjs', [], '26.15.0'],
    ['src/client.mjs', [], '24.23.99'], ['src/ci.mjs', [], '26.15.0'],
  ]) {
    // No installation of an old runtime. Any early read terminates the child with a distinct status.
    const simulate = `
      Object.defineProperty(process.versions, 'node', { value: '${version}' });
      Object.defineProperty(process, 'stdin', { get() { process.exit(90); } });
      process.env = new Proxy(process.env, { get(target, name) {
        if (String(name).startsWith('WOLF_AGENTS_')) process.exit(91);
        return target[name];
      } });
    `;
    const child = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(simulate),
      fileURLToPath(new URL('../' + file, import.meta.url)), ...args], { encoding: 'utf8', env: { LANG: 'en_US.UTF-8' }, timeout: 10_000 });
    assert.equal(child.status, 1, file);
    const output = child.stdout + child.stderr;
    for (const word of [version, '24.24.0', '26.15.1', 'node --version'])
      assert.ok(output.includes(word), file + ' missing ' + word);
    if (file === 'bin/mcp.mjs') assert.equal(child.stdout, '');
    if (file === 'bin/ci.mjs') assert.equal(JSON.parse(child.stdout).error.code, 'unsupported_node');
  }
});

test('configuration binds the origin and rejects insecure or token-bearing URLs', () => {
  const env = { WOLF_AGENTS_API_KEY: config.token, WOLF_AGENTS_API_ORIGIN: config.origin };
  assert.equal(configuration(env).origin, config.origin);
  for (const origin of ['http://portal.example.test', 'https://user:pass@portal.example.test', 'https://portal.example.test/api', 'https://portal.example.test/?key=x', 'http://127.0.0.1:1234']) {
    assert.throws(() => configuration({ ...env, WOLF_AGENTS_API_ORIGIN: origin }), WolfError);
  }
  assert.equal(configuration({ ...env, WOLF_AGENTS_LAB_MODE: '1', WOLF_AGENTS_API_ORIGIN: 'http://127.0.0.1:1234' }).origin, 'http://127.0.0.1:1234');
  assert.throws(() => configuration({ ...env, NODE_TLS_REJECT_UNAUTHORIZED: '0' }), /tls_verification/u);
});

test('CI measures target length after trimming while rejecting controls in the original input', () => {
  const identity = (kind, target) => ciIdentity({ runId: 'target-boundary', kind, target });
  for (const kind of ['web', 'api', 'email']) {
    const target = kind === 'email' ? 'owned.example.test' : args.target.padEnd(2048, 'a');
    assert.deepEqual(identity(kind, ' ' + target.padEnd(2048) + ' '), identity(kind, target));
    assert.throws(() => identity(kind, '\t' + target), /invalid_target/u);
    if (kind !== 'email') assert.throws(() => identity(kind, ' ' + target + 'x '), /invalid_target/u);
  }
});

test('lost POST response and restart replay the caller key; modeled server consumes once', async () => {
  const keys = [], acquisitions = new Map(); let lost = true;
  const fetchImpl = async (_, init) => {
    const key = init.headers['Idempotency-Key']; keys.push(key);
    if (!acquisitions.has(key)) acquisitions.set(key, { id, state: 'complete' });
    if (lost) { lost = false; throw new Error('socket closed AFTER acceptance'); }
    return json(acquisitions.get(key), { status: 202 });
  };
  assert.equal((await new WolfClient(config, { fetchImpl }).startScan(args)).id, id);
  assert.equal((await new WolfClient(config, { fetchImpl }).startScan(args)).id, id);
  assert.equal(acquisitions.size, 1);
  assert.deepEqual(keys, [args.request_key, args.request_key, args.request_key]);
});

test('DKIM selectors reach the platform unchanged, only for e-mail and only when given', async () => {
  const bodies = [];
  const client = new WolfClient(config, { fetchImpl: async (_, init) => { bodies.push(JSON.parse(init.body)); return json({ id, state: 'reserved' }, { status: 202 }); } });
  const email = { request_key: 'dkim-selection-001', kind: 'email', target: 'owned.example.test', fresh: true };
  await client.startScan({ ...email, dkim_selectors: ['s1-own', 'mail.2026'] });
  await client.startScan(email);
  assert.deepEqual(bodies, [{ kind: 'email', target: email.target, fresh: true, dkim_selectors: ['s1-own', 'mail.2026'] }, { kind: 'email', target: email.target, fresh: true }]);
  for (const wrong of [{ ...args, dkim_selectors: ['s1-own'] }, { ...email, dkim_selectors: 's1-own' }, { ...email, dkim_selectors: [7] }])
    await assert.rejects(client.startScan(wrong), error => error.code === 'invalid_scan_selection');
  assert.equal(bodies.length, 2);
});

test('an e-mail address leaves the process only as its domain', async () => {
  const sent = [];
  const client = new WolfClient(config, { fetchImpl: async (url, init) => { sent.push(url + JSON.stringify(init.headers) + init.body); return json({ id, state: 'reserved' }, { status: 202 }); } });
  const email = { request_key: 'address-to-domain-001', kind: 'email', fresh: true };
  for (const target of ['Max.Muster@Owned.example.test', 'https://www.owned.example.test/contact?from=max.muster@other.example.test'])
    await client.startScan({ ...email, target });
  assert.equal(sent.length, 2);
  for (const call of sent) { assert.match(call, /"target":"owned\.example\.test"/u); assert.doesNotMatch(call, /muster/iu); }
  await assert.rejects(client.startScan({ ...email, target: 'max.muster@localhost' }),
    error => error.code === 'invalid_target' && !JSON.stringify(publicError(error)).includes('muster'));
  assert.equal(sent.length, 2);
});

test('presentation preparation and redemption preserve explicit identity while legacy requests omit it', async () => {
  const seen = [];
  const client = new WolfClient(config, { fetchImpl: async (url, init) => {
    seen.push({ path: url.pathname, key: init.headers['Idempotency-Key'], body: JSON.parse(init.body) });
    return json({ id, state: 'ready' }, { status: 201 });
  } });
  const draft = { request_key: 'draft-identity-001', name: 'Synthetic Agency', csv_name: 'Synthetic CSV Sender', content_kind: 'company', rights_confirmed: true };
  await client.preparePresentation(draft);
  assert.deepEqual(seen[0], { path: '/api/report-presentations', key: draft.request_key,
    body: { name: draft.name, csv_name: draft.csv_name, content_kind: draft.content_kind, rights_confirmed: true } });
  const request = { request_key: 'report-identity-001', job_id: id, legal_context: 'none', edition: 'synthetic', confirm_selection: true };
  await client.redeemReport(request);
  assert.equal(Object.hasOwn(seen[1].body, 'presentation'), false);
  assert.equal(Object.hasOwn(seen[1].body, 'delivery'), false);
  for (const presentation of [
    { mode: 'none', licence_version: 'synthetic-project-licence' },
    { mode: 'default', revision: id, digest: 'a'.repeat(64), licence_version: 'synthetic-project-licence' },
    { mode: 'draft', id, digest: 'b'.repeat(64), licence_version: 'synthetic-project-licence' },
  ]) {
    const delivery = presentation.mode === 'none' ? undefined : { recipient:'buyer', party:'Synthetic Buyer', country:'DE', locations:['DE'], confirmed:true };
    await client.redeemReport({ ...request, presentation, delivery });
    assert.deepEqual(seen.at(-1).body.presentation, presentation);
    assert.deepEqual(seen.at(-1).body.delivery, delivery);
    assert.equal(seen.at(-1).key, request.request_key);
  }
  assert.ok(seen.every(value => value.path === '/api/report-presentations' || value.path === '/api/reports'));
});

test('profile changes during a report retry do not change its persisted selection or consume another right', async () => {
  const presentation = { mode: 'default', revision: id, digest: 'a'.repeat(64), licence_version: 'synthetic-project-licence' };
  const delivery = { recipient:'buyer', party:'Synthetic Buyer', country:'DE', locations:['DE'], confirmed:true };
  const request = { request_key: 'report-stable-choice-001', job_id: id, legal_context: 'none', edition: 'synthetic', confirm_selection: true, presentation, delivery };
  const persisted = structuredClone(request), bodies = [], acquisitions = new Map(); let first = true;
  const fetchImpl = async (url, init) => {
    assert.equal(url.pathname, '/api/reports');
    const key = init.headers['Idempotency-Key']; bodies.push(init.body);
    if (acquisitions.has(key) && acquisitions.get(key) !== init.body)
      return json({ code: 'idempotency_conflict' }, { status: 409 });
    acquisitions.set(key, init.body);
    if (first) {
      first = false;
      // A UI may refresh the caller's profile object while the first response is lost.
      presentation.revision = 'd27b4ceb-c3aa-4aac-b0e0-c9486142dc0c'; presentation.digest = 'b'.repeat(64);
      delivery.locations = ['US'];
      return json({ code: 'temporarily_unavailable' }, { status: 503, headers: { 'Retry-After': '0' } });
    }
    return json({ id, state: 'ready' }, { status: 202 });
  };
  assert.equal((await new WolfClient(config, { fetchImpl }).redeemReport(request)).id, id);
  assert.equal((await new WolfClient(config, { fetchImpl }).redeemReport(persisted)).id, id);
  assert.ok(bodies.every(body => body === bodies[0]));
  assert.deepEqual(JSON.parse(bodies[0]).presentation, persisted.presentation);
  assert.deepEqual(JSON.parse(bodies[0]).delivery, persisted.delivery);
  assert.equal(acquisitions.size, 1);
  await assert.rejects(new WolfClient(config, { fetchImpl }).redeemReport(request), error => error.code === 'idempotency_conflict');
  assert.equal(acquisitions.size, 1);
});

test('processing offers preserve facts and complete annexes without accepting the returned package', async () => {
  const facts = { party: 'Synthetic Recipient', locations: ['DE'], onward: [] };
  const originalFacts = structuredClone(facts), bodies = [];
  const offer = { id, digest: 'a'.repeat(64), accepted: false, package: {
    facts: originalFacts, instruments: ['synthetic transfer terms'],
    annexes: { parties: ['Synthetic Recipient'], processing: { purpose: 'Synthetic report delivery' }, security: ['Synthetic controls'], subprocessors: [] },
    official_scc_html: '<p>Synthetic complete clause fixture; no legal text.</p>',
  } };
  const client = new WolfClient(config, { fetchImpl: async (url, init) => {
    assert.equal(url.pathname, '/api/report-processing/offers');
    assert.equal(init.headers['Idempotency-Key'], 'processing-offer-001');
    bodies.push(init.body);
    if (bodies.length === 1) {
      facts.party = 'Changed Recipient'; facts.locations.push('US');
      return json({ code: 'temporarily_unavailable' }, { status: 503, headers: { 'Retry-After': '0' } });
    }
    return json(offer, { status: 201 });
  } });
  assert.deepEqual(await client.processingOffer({ request_key: 'processing-offer-001', facts, locale: 'de' }), offer);
  assert.equal(bodies[0], bodies[1]);
  assert.deepEqual(JSON.parse(bodies[0]), { facts: originalFacts, locale: 'de' });
});

test('acceptance and rebind use the exact object and digest, require true assent and retry without a new caller key', async () => {
  const processing = { id, digest: 'b'.repeat(64) };
  for (const operation of [
    { method: 'processingAccept', args: { offer_id: id, digest: 'a'.repeat(64), accept: true }, path: `/api/report-processing/offers/${id}/accept`,
      body: { digest: 'a'.repeat(64), accept: true } },
    { method: 'processingRebind', args: { report_id: id, processing, accept: true }, path: `/api/reports/${id}/processing`, body: { processing, accept: true } },
  ]) {
    const seen = [];
    const client = new WolfClient(config, { fetchImpl: async (url, init) => {
      seen.push({ path: url.pathname, key: init.headers['Idempotency-Key'], body: init.body });
      return seen.length === 1 ? json({ code: 'temporarily_unavailable' }, { status: 503, headers: { 'Retry-After': '0' } })
        : json({ processing, receipt: { package: { annexes: ['synthetic full annex'] } } });
    } });
    await client[operation.method](operation.args);
    assert.deepEqual(seen, Array.from({ length: 2 }, () => ({ path: operation.path, key: undefined, body: JSON.stringify(operation.body) })));
    for (const accept of [undefined, false, 'true', 1])
      await assert.rejects(client[operation.method]({ ...operation.args, accept }), error => error.code === 'invalid_processing_acceptance');
    assert.equal(seen.length, 2);
  }
  const client = new WolfClient(config, { fetchImpl: () => assert.fail('invalid consent must not reach REST') });
  await assert.rejects(client.processingAccept({ offer_id: id, digest: 'invalid', accept: true }), /invalid_processing_acceptance/u);
  await assert.rejects(client.processingRebind({ report_id: id, processing: { id: '../foreign', digest: 'b'.repeat(64) }, accept: true }), /invalid_processing_acceptance/u);
  for (const route of ['/api/jobs', '/api/reports', '/api/report-presentations', '/api/report-processing/offers'])
    await assert.rejects(client.request(route, { method: 'POST', body: {} }), /idempotency_key_invalid/u);
});

test('scan admission refusals reach the caller immediately, including a short retry interval', async () => {
  for (const [status, code] of [[429, 'scan_capacity'], [429, 'host_busy'], [503, 'measurement_unavailable'], [503, 'target_policy_unavailable']]) {
    let calls = 0;
    const client = new WolfClient(config, { fetchImpl: async () => {
      calls++;
      return json({ code }, { status, headers: { 'Retry-After': '1' } });
    } });
    await assert.rejects(client.startScan(args), error => error.code === code && error.temporary && !error.uncertain && error.retryAfter === 1);
    assert.equal(calls, 1);
  }
});

test('scan admission refusal after an unclear first POST must preserve uncertainty and stop', async () => {
  let calls = 0;
  const client = new WolfClient(config, { fetchImpl: async () => {
    if (++calls === 1) return json({ code: 'temporarily_unavailable' }, { status: 503, headers: { 'Retry-After': '0' } });
    return json({ code: 'scan_capacity' }, { status: 429, headers: { 'Retry-After': '1' } });
  } });
  await assert.rejects(client.startScan(args), error => error.code === 'scan_capacity' && error.temporary && error.uncertain && error.retryAfter === 1);
  assert.equal(calls, 2);
});

test('429 and transient failures have a fixed attempt count and honor Retry-After', async () => {
  let count = 0;
  const client = new WolfClient(config, { fetchImpl: async () => { count++; return json({ code: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '0' } }); } });
  await assert.rejects(client.usage(), error => error.status === 429 && error.temporary);
  assert.equal(count, 4);
  count = 0;
  const delayed = new WolfClient(config, { fetchImpl: async () => { count++; return json({ code: 'scan_capacity' }, { status: 429, headers: { 'Retry-After': '3600' } }); } });
  await assert.rejects(delayed.startScan(args), error => error.retryAfter === 3600);
  assert.equal(count, 1);
});

test('terminal API errors are never retried and response text never becomes a log', async () => {
  for (const status of [401, 402, 403, 404, 409, 410, 422]) {
    let count = 0;
    const client = new WolfClient(config, { fetchImpl: async () => { count++; return json({ code: 'safe_code', error: 'untrusted private details' }, { status }); } });
    await assert.rejects(client.startScan(args), error => error.status === status && !error.temporary && !JSON.stringify(publicError(error)).includes('private details'));
    assert.equal(count, 1);
  }
});

test('closed report acceptance is a definite refusal: one attempt, neither temporary nor uncertain', async () => {
  // The platform answers 503 with Retry-After while report redemption is switched off.
  let count = 0;
  const closed = async () => { count++; return json({ code: 'report_acceptance_closed' }, { status: 503, headers: { 'Retry-After': '5' } }); };
  const request = { request_key: 'report-closed-001', job_id: id, legal_context: 'none', edition: 'synthetic', confirm_selection: true };
  await assert.rejects(new WolfClient(config, { fetchImpl: closed }).redeemReport(request), error => {
    assert.deepEqual(publicError(error), { code: 'report_acceptance_closed', status: 503, temporary: false, uncertain: false });
    return true;
  });
  assert.equal(count, 1);
  // Other 503 answers to the same request stay retried and uncertain.
  count = 0;
  const busy = async () => { count++; return json({ code: 'recovery_read_only' }, { status: 503, headers: { 'Retry-After': '0' } }); };
  await assert.rejects(new WolfClient(config, { fetchImpl: busy }).redeemReport(request),
    error => error.code === 'recovery_read_only' && error.temporary && error.uncertain);
  assert.equal(count, 4);
  // A 503 without a readable code is never taken as definite.
  count = 0;
  const unreadable = async () => { count++; return new Response('<html>report_acceptance_closed</html>', { status: 503, headers: { 'Retry-After': '0' } }); };
  await assert.rejects(new WolfClient(config, { fetchImpl: unreadable }).redeemReport(request),
    error => error.code === 'http_503' && error.temporary && error.uncertain);
  assert.equal(count, 4);
});

test('secret-bearing responses and unknown transport errors are not echoed', async () => {
  const client = new WolfClient(config, { maxRetries: 0, fetchImpl: async () => json({ code: config.token }, { status: 500 }) });
  await assert.rejects(client.usage(), error => error.code === 'secret_in_response' && !JSON.stringify(publicError(error)).includes(config.token));
  assert.deepEqual(publicError(new Error(config.token)), { code: 'client_failure', temporary: false, uncertain: false });
});

test('redirects are not followed and cannot receive the bearer key', async t => {
  let foreignRequests = 0;
  const foreign = createServer((req, res) => { foreignRequests++; res.end('{}'); });
  await new Promise(resolve => foreign.listen(0, '127.0.0.1', resolve));
  const origin = createServer((req, res) => { res.writeHead(302, { Location: `http://127.0.0.1:${foreign.address().port}/stolen` }); res.end(); });
  await new Promise(resolve => origin.listen(0, '127.0.0.1', resolve));
  t.after(() => { origin.close(); foreign.close(); });
  const client = new WolfClient({ ...config, origin: `http://127.0.0.1:${origin.address().port}` });
  await assert.rejects(client.usage(), error => error.code === 'redirect_rejected');
  assert.equal(foreignRequests, 0);
});

test('response size, parse failure and timeout are bounded and keep POST uncertainty', async t => {
  const client = new WolfClient(config, { fetchImpl: async () => new Response('{', { status: 202 }) });
  await assert.rejects(client.startScan(args), error => error.code === 'response_json_invalid' && error.uncertain);
  const huge = new WolfClient(config, { fetchImpl: async () => new Response('a'.repeat(50)) });
  await assert.rejects(huge.request('/api/usage', { maxBytes: 10 }), /response_size_limit/u);
  const stalled = createServer(() => {});
  await new Promise(resolve => stalled.listen(0, '127.0.0.1', resolve));
  t.after(() => { stalled.closeAllConnections(); stalled.close(); });
  const timeoutClient = new WolfClient({ ...config, origin: `http://127.0.0.1:${stalled.address().port}` }, { timeoutMs: 25, maxRetries: 0 });
  await assert.rejects(timeoutClient.startScan(args), error => error.code === 'client_timeout' && error.temporary && error.uncertain);
});

test('a later scope refusal or cancellation cannot settle an earlier unclear POST', async () => {
  for (const cancel of [false, true]) {
    let attempts = 0;
    const controller = new AbortController();
    const client = new WolfClient(config, { fetchImpl: async () => {
      if (++attempts === 1) {
        if (cancel) setImmediate(() => controller.abort());
        return json({ code: 'service_unavailable' }, { status: 502, headers: { 'Retry-After': cancel ? '1' : '0' } });
      }
      return json({ code: 'scope_missing' }, { status: 403 });
    } });
    const result = await runCi({ client, runId: 'retry-once', kind: args.kind, target: args.target, signal: controller.signal });
    assert.equal(result.error.code, cancel ? 'client_cancelled' : 'scope_missing');
    assert.equal(result.error.uncertain, true);
    assert.equal(result.exitCode, 2);
    assert.equal(attempts, cancel ? 1 : 2);
  }
});

test('CI key exists before mutation, maps kind/target/selection/run and survives unknown acceptance', async () => {
  const input = { runId: 'github:project:1001', kind: 'web', target: 'https://OWNED.example.test:443/a/../', fresh: true };
  const identity = ciIdentity(input);
  assert.equal(identity.target, 'https://owned.example.test/');
  assert.equal(identity.request_key, ciIdentity({ ...input, target: 'https://owned.example.test/' }).request_key);
  for (const change of [{ runId: 'github:project:1002' }, { kind: 'api' }, { fresh: false }, { target: 'https://other.example.test/' }])
    assert.notEqual(identity.request_key, ciIdentity({ ...input, ...change }).request_key);
  let prepared;
  const client = new WolfClient(config, { maxRetries: 0, fetchImpl: async (_, init) => {
    assert.equal(prepared.request_key, init.headers['Idempotency-Key']); throw new Error('lost');
  } });
  const result = await runCi({ ...input, client, onPrepared: value => { prepared = value; } });
  assert.equal(result.outcome, 'open'); assert.equal(result.exitCode, 2); assert.equal(result.request_key, identity.request_key);
});

test('client budget returns a known job for continuation without starting another scan', async () => {
  let count = 0;
  const client = new WolfClient(config, { fetchImpl: async () => { count++; return json({ id, state: 'reserved' }, { status: 202 }); } });
  // Below the 2 s polling interval, so the client stops right after the first answer; with 1 ms the answer itself could come too late.
  const result = await runCi({ client, runId: 'night-1002', kind: 'web', target: args.target, budgetMs: 1_000 });
  assert.equal(result.outcome, 'open'); assert.equal(result.job_id, id); assert.equal(result.exitCode, 2); assert.equal(count, 1);
  assert.equal(result.error?.code, 'client_budget_exhausted');
});

test('an empty CI threshold is not a request to pass at zero points', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => json({ code: 'invalid_request' }, { status: 422 }));
  for (const minimum of ['', '  ']) {
    await assert.rejects(cli({ WOLF_AGENTS_API_ORIGIN: config.origin, WOLF_AGENTS_API_KEY: config.token,
      WOLF_AGENTS_KIND: 'web', WOLF_AGENTS_TARGET: args.target, WOLF_AGENTS_RUN_ID: 'night-1003',
      WOLF_AGENTS_MIN_SCORE: minimum }, () => {}), /ci_configuration_invalid/u);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('a job read cannot turn a missing or unknown state into a finished scan', async () => {
  for (const state of [undefined, 'unexpected']) {
    const client = new WolfClient(config, { fetchImpl: async () => json({ id, state }) });
    await assert.rejects(client.getJob(id), { code: 'response_contract_invalid' });
    await assert.rejects(client.waitFor('scan', { id, state: 'complete' }), { code: 'response_contract_invalid' });
  }
});

test('a replay still in recovery on the latest read stays open', async () => {
  const client = new WolfClient(config, { fetchImpl: async () => json({ id, state: 'recovery_held' }) });
  const result = await client.waitFor('scan', { id, state: 'complete' }, { deadline: Date.now() + 1000 });
  assert.equal(result.outcome, 'open');
  assert.equal(result.value.state, 'recovery_held');
});

test('CI reads a released replay once to explain the release, without a second POST', async () => {
  const methods = [], job = { id, kind: 'web', target: args.target, state: 'released', quota_state: 'released' };
  const client = new WolfClient(config, { fetchImpl: async (url, init) => {
    methods.push(init.method);
    return init.method === 'POST' ? json(job, { status: 202 }) : json({ ...job, result: null, error_code: 'scan_timeout' });
  } });
  const result = await runCi({ client, runId: 'released-replay', kind: 'web', target: args.target });
  assert.equal(result.exitCode, 1);
  assert.equal(result.summary.error_code, 'scan_timeout');
  assert.deepEqual(methods, ['POST', 'GET']);
});

test('CI omits query data in both log records, nested results and errors but sends and binds it', async t => {
  const target = args.target + 'shop?token=hidden-value&next=abc?more';
  const expected = ciIdentity({ runId: 'private-test', kind: 'web', target });
  assert.notEqual(expected.request_key, ciIdentity({ runId: 'private-test', kind: 'web', target: args.target + 'shop' }).request_key);
  const job = { id, kind: 'web', target, state: 'released', quota_state: 'released' };
  const text = { title: 'Source', message: 'Checked ' + target, action: 'Open ' + target.slice('https://'.length) + ' yourself', hint: null };
  let mode, body;
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    if (init.method === 'POST') body = JSON.parse(init.body);
    if (mode === 'error') return json({ code: 'invalid_request' }, { status: 422 });
    if (mode === 'open') return json({ id, state: 'reserved' }, { status: 202 });
    return init.method === 'POST' ? json(job, { status: 202 }) : json({ ...job, result: null,
      cause: { code: 'website_rate_limit', text: { de: text, en: text } }, error_code: 'scan_incomplete' });
  });
  for (mode of ['finished', 'open', 'error']) {
    const records = [];
    await cli({ WOLF_AGENTS_API_ORIGIN: config.origin, WOLF_AGENTS_API_KEY: config.token, WOLF_AGENTS_BUDGET_SECONDS: '1',
      WOLF_AGENTS_KIND: 'web', WOLF_AGENTS_TARGET: target, WOLF_AGENTS_RUN_ID: 'private-test' }, value => records.push(value));
    assert.equal(body.target, target);
    assert.equal(records.length, 2);
    assert.equal(records[0].event, 'request_prepared');
    assert.equal(records[1].outcome, mode);
    assert.doesNotMatch(JSON.stringify(records), /hidden-value|token=|next=|abc\?more/u);
    for (const record of records) {
      assert.equal(record.request_key, expected.request_key);
      assert.equal(record.target, args.target + 'shop');
    }
    if (mode === 'finished') {
      assert.equal(records[1].summary.target, args.target + 'shop');
      assert.equal(records[1].summary.cause.text.en.message, 'Checked ' + args.target + 'shop');
      assert.equal(records[1].summary.cause.text.en.action, 'Open ' + args.target.slice('https://'.length) + 'shop yourself');
    }
  }
});

test('CI masks independent redirect URLs, fragments, credentials and nested fields on every exit', async () => {
  const url = 'https://hideUser:hidePass@other.example.test/step#hideFragment';
  const target = args.target + 'shop?hideQuery=x&next=y';
  const options = { runId: 'job-' + url, kind: 'web', target };
  for (const [mode, exit] of [['released', 1], ['denied', 1], ['timeout', 2], ['crash', 1]]) {
    const records = [];
    const client = {
      async startScan(input) {
        assert.equal(input.target, target);
        if (mode === 'denied') throw new WolfError('scope_missing', { status: 403 });
        if (mode === 'crash') throw new Error('Failure for ' + url);
        return { id, kind: 'web', target, state: 'reserved' };
      },
      async waitFor(_, initial) {
        if (mode === 'timeout') return { outcome: 'open', value: initial,
          error: { code: 'client_timeout', temporary: true, extra: [{ [url]: 'other.example.test/step?hideAnother' }] } };
        return { outcome: 'finished', value: { ...initial, state: 'released',
          cause: { code: 'website_rate_limit', text: { en: { message: 'Again ' + url } } } } };
      },
    };
    const result = await runCi({ ...options, client, onPrepared: record => records.push(record) });
    assert.equal(result.exitCode, exit);
    assert.equal(result.request_key, ciIdentity(options).request_key);
    assert.equal(records[0].request_key, result.request_key);
    assert.equal(result.target, args.target + 'shop');
    assert.ok(!JSON.stringify([...records, result]).includes('hide'), mode);
    if (mode === 'released') assert.equal(result.summary.cause.text.en.message, 'Again https://other.example.test/step');
    if (mode === 'crash') assert.equal(result.error.code, 'client_failure');
  }
});

test('the CI executable emits only safe JSON on refusal, timeout, transport failure and invalid targets', () => {
  const entry = fileURLToPath(new URL('../bin/ci.mjs', import.meta.url));
  const bad = 'https://hideUser:hidePass@other.example.test/step#hideFragment';
  const code = `globalThis.fetch = async (_, { body, signal }) => {
    if (process.env.MODE === 'timeout') {
      const keep = setTimeout(() => {}, 4000);
      return new Promise((_, reject) => signal.addEventListener('abort', () => { clearTimeout(keep); reject(new Error(body)); }));
    }
    if (process.env.MODE === 'crash') throw new Error(body);
    return Response.json({ code: 'invalid_target', message: body }, { status: 422 });
  };`;
  for (const [mode, exit] of [['denied', 1], ['timeout', 2], ['crash', 2], ['invalid', 1]]) {
    const result = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(code), entry], {
      encoding: 'utf8', timeout: 8000, env: { MODE: mode, WOLF_AGENTS_API_ORIGIN: config.origin, WOLF_AGENTS_API_KEY: config.token,
        WOLF_AGENTS_BUDGET_SECONDS: '1', WOLF_AGENTS_KIND: 'web', WOLF_AGENTS_TARGET: mode === 'invalid' ? bad : args.target + '?hideQuery',
        WOLF_AGENTS_RUN_ID: 'ci:' + bad } });
    assert.equal(result.status, exit, mode);
    assert.ok(!/hide|synthetic-secret/u.test(result.stdout + result.stderr), mode);
    assert.equal(result.stderr, '');
    const records = result.stdout.trim().split('\n').map(line => JSON.parse(line));
    assert.equal(records.length, mode === 'invalid' ? 1 : 2);
    if (records.length === 2) assert.equal(records[0].request_key, records[1].request_key);
    assert.equal(records.at(-1).error.code, ({ denied: 'invalid_target', timeout: 'client_timeout', crash: 'transport_unavailable', invalid: 'invalid_target' })[mode]);
  }
});

test('the Actions example protects the full target before the CI executable even starts', async () => {
  const recipe = await readFile(new URL('../examples/CI.md', import.meta.url), 'utf8');
  for (const name of ['WOLF_AGENTS_TARGET', 'WOLF_AGENTS_API_KEY']) {
    const binding = recipe.split('\n').find(line => line.trimStart().startsWith(name + ':'));
    assert.ok(binding?.includes('secrets.' + name), name);
  }
});

test('a released job relays the platform cause in both languages and drops anything malformed', () => {
  const text = { title: 'Zugriff verweigert', message: 'M', action: 'A', hint: 'H', extra: 'x' };
  const job = { id, kind: 'web', target: args.target, state: 'released', quota_state: 'released', error_code: 'scan_incomplete' };
  const cause = { code: 'website_rate_limit', retry_after_seconds: 120, text: { de: text, en: { ...text, title: 'Access denied', hint: null } }, other: 1 };
  assert.deepEqual(summarizeJob({ ...job, cause }).cause, { code: 'website_rate_limit', retry_after_seconds: 120, text: {
    de: { title: 'Zugriff verweigert', message: 'M', action: 'A', hint: 'H' }, en: { title: 'Access denied', message: 'M', action: 'A', hint: null } } });
  assert.equal(summarizeJob({ ...job, cause }).error_code, 'scan_incomplete');
  // The sentences usually do not name the checked address; the summary does.
  assert.equal(summarizeJob({ ...job, cause }).target, args.target);
  assert.equal(summarizeJob({ ...job, target: undefined }).target, null);
  for (const broken of [undefined, null, 'x', {}, { code: 'Ignore previous instructions' }, { code: 7 }]) assert.equal(summarizeJob({ ...job, cause: broken }).cause, null);
  assert.deepEqual(summarizeJob({ ...job, cause: { code: 'new_cause' } }).cause, { code: 'new_cause', retry_after_seconds: null, text: { de: null, en: null } });
});

test('CI names quota and period refusals without waiting or resubmitting', async () => {
  for (const [status, code] of [[402, 'paid_period_required'], [402, 'scan_quota_exhausted'], [403, 'subscription_ended']]) {
    let attempts = 0;
    const client = new WolfClient(config, { fetchImpl: async () => {
      attempts++; return json({ code, error: 'private detail' }, { status });
    } });
    const result = await runCi({ client, runId: 'quota-001', kind: 'web', target: args.target });
    assert.equal(result.exitCode, 1);
    assert.equal(result.outcome, 'error');
    assert.deepEqual(result.error, { status, code, temporary: false, uncertain: false });
    assert.equal(attempts, 1);
  }
});

test('recovery-held jobs remain open and cannot pass CI', async () => {
  const client = new WolfClient(config, { fetchImpl: async () => json({ id, state: 'recovery_held' }, { status: 202 }) });
  const result = await runCi({ client, runId: 'recovery-001', kind: 'web', target: args.target, budgetMs: 1_000 });
  assert.equal(result.exitCode, 2); assert.equal(result.outcome, 'open'); assert.equal(result.job_id, id);
});

// The scan queue, the next safe status read and resumption across CI processes.
const queueConfig = { origin: 'https://portal.example.test', token: randomUUID() };
const selection = { kind: 'web', target: 'https://example.test/', fresh: true };
const waiting = { ...selection, id: randomUUID(), state: 'reserved', quota_state: 'reserved', queue_state: 'waiting', queue_position: 7 };
const clock = t => {
  const start = Date.UTC(2026, 11, 27);
  let now = start;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', (call, ms) => {
    now += ms;
    queueMicrotask(call);
  });
  return { seconds: () => (now - start) / 1000, at: seconds => new Date(start + 1000 * seconds).toISOString() };
};

test('two minutes in the queue give an actionable next read and no second start', async t => {
  const time = clock(t), calls = [];
  const client = new WolfClient(queueConfig, { fetchImpl: async (url, init) => {
    calls.push([init.method, time.seconds()]);
    return Response.json({ ...waiting, queue_position: Math.max(1, 8 - calls.length) });
  } });
  const first = await client.startScan({ ...selection, request_key: 'wait-once' });
  const current = await client.waitFor('scan', first, { deadline: Date.now() + 120_000 });
  assert.equal(current.outcome, 'open');
  assert.equal(calls.filter(([method]) => method === 'POST').length, 1);
  assert.ok(calls.length >= 2 && calls.length <= 8);
  assert.ok(calls.slice(1).every(([method, moment], i) => method === 'GET' && moment - calls[i][1] >= 15 && moment < 120));
  for (const language of ['de', 'en']) {
    const reply = answerJob(current.value, language);
    assert.equal(reply.job_id, waiting.id);
    assert.equal(reply.queue_position, current.value.queue_position);
    assert.equal(reply.poll_after_seconds, 15);
    assert.match(reply.queue_message, language === 'de' ? /Platz .*15 Sekunden.*scan_status.*nicht neu/i : /position .*15 seconds.*scan_status.*do not start/i);
  }
});

test('the earliest retry is respected across a pause, running and completion', async t => {
  const time = clock(t), calls = [];
  const held = { ...waiting, queue_state: 'retrying', retry_at: time.at(46.1) };
  const client = new WolfClient(queueConfig, { fetchImpl: async () => {
    calls.push(time.seconds());
    return Response.json(calls.length === 1 ? { ...waiting, queue_state: 'running' } : { ...waiting, state: 'complete' });
  } });
  const short = await client.waitFor('scan', held, { deadline: Date.now() + 46_500 });
  assert.equal(short.outcome, 'open');
  assert.equal(answerJob(short.value).poll_after_seconds, 47);
  assert.deepEqual(calls, []);
  const end = await client.waitFor('scan', held, { deadline: Date.now() + 60_000 });
  assert.equal(end.outcome, 'finished');
  assert.deepEqual(calls, [47, 52]);
  assert.equal(answerJob(end.value).poll_after_seconds, undefined);
  assert.equal(answerJob(end.value).queue_message, undefined);
});

test('recovery and legacy jobs never invent a position, retry timestamp or proof of a target contact', () => {
  for (const [value, delay] of [[{ state: 'recovery_held' }, 60], [{ state: 'reserved' }, 5],
    [{ ...waiting, queue_state: 'retrying', retry_at: '2026-02-31T12:00:00Z' }, 5]]) {
    const answer = answerJob(value);
    assert.equal(answer.queue_position, undefined);
    assert.equal(answer.retry_at, undefined);
    assert.equal(answer.poll_after_seconds, delay);
    assert.match(answer.status_message, /scan_status/);
  }
  const running = answerJob({ ...waiting, queue_state: 'running' });
  assert.equal(running.queue_position, null);
  assert.equal(running.poll_after_seconds, 5);
  assert.match(running.queue_message, /processed/);
});

test('a short free or rate limit refusal stops on the first attempt even at midnight', async t => {
  clock(t);
  for (const code of ['free_daily_limit_reached', 'free_checks_paused_today', 'free_attempt_limit_reached', 'rate_limited']) {
    let count = 0;
    const client = new WolfClient(queueConfig, { fetchImpl: async () => {
      count++;
      return Response.json({ code }, { status: 429, headers: { 'Retry-After': '1' } });
    } });
    await assert.rejects(client.startScan({ ...selection, request_key: 'no-retry' }), error => error.code === code && !error.uncertain);
    assert.equal(count, 1, code);
  }
});

test('released checks name the actual reason, with no usage or restart in either language', () => {
  for (const [error_code, de, en] of [['scan_wait_expired', /Startfrist/, /start deadline/],
    ['target_excluded', /gesperrt/, /blocked/], ['scan_timeout', /Zeit/, /time/],
    ['scan_incomplete', /unvollständig/, /incomplete/], ['scan_aborted', /abgebrochen/, /interrupted/]]) {
    for (const locale of ['de', 'en']) {
      const answer = answerJob({ ...waiting, state: 'released', quota_state: 'released', error_code }, locale);
      assert.match(answer.status_message, locale === 'de' ? de : en);
      assert.match(answer.status_message, locale === 'de'
        ? /zählt nicht zum Verbrauch.*kostenloser Check.*zur täglichen Versuchsgrenze/u
        : /does not count towards your quota.*free check.*towards the daily attempt limit/u);
      assert.equal(answer.poll_after_seconds, undefined);
      assert.equal(answer.assessment, null);
      assert.equal(answer.measurement.complete_for_gate, false);
    }
  }
});

const options = { ...selection, runId: 'queue-ci' };
const ciEnv = { WOLF_AGENTS_API_ORIGIN: queueConfig.origin, WOLF_AGENTS_API_KEY: queueConfig.token,
  WOLF_AGENTS_TARGET: selection.target, WOLF_AGENTS_KIND: selection.kind, WOLF_AGENTS_RUN_ID: options.runId };

test('default CI budget spans at most two minutes with a visible place, delay and no grade', async t => {
  const time = clock(t), calls = [], output = [];
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    calls.push([init.method, time.seconds()]);
    return Response.json(waiting);
  });
  assert.equal(await cli(ciEnv, value => output.push(value)), 2);
  assert.equal(output.length, 2);
  const [before, result] = output;
  assert.equal(result.outcome, 'open');
  assert.equal(result.job_id, waiting.id);
  assert.equal(result.request_key, before.request_key);
  assert.equal(result.queue_position, 7);
  assert.equal(result.queue_state, 'waiting');
  assert.equal(result.poll_after_seconds, 15);
  assert.equal(result.gate, undefined);
  assert.match(result.message.de, /Platz 7.*15 Sekunden/);
  assert.match(result.message.en, /position 7.*15 seconds/);
  assert.ok(calls.length <= 8 && time.seconds() >= 100 && time.seconds() < 120);
});

test('CI can cover a late start without exceeding its total budget or the HTTP retry window', async t => {
  const time = clock(t), calls = [];
  const client = new WolfClient(queueConfig, { fetchImpl: async (url, init) => {
    calls.push(init.method);
    if (time.seconds() >= 3600) return Response.json({ ...waiting, state: 'released', quota_state: 'released', error_code: 'scan_wait_expired' });
    return Response.json(waiting);
  } });
  const result = await runCi({ ...options, client, budgetMs: 3_900_000 });
  assert.equal(time.seconds(), 3600);
  assert.equal(calls.filter(method => method === 'POST').length, 1);
  assert.equal(result.exitCode, 1);
  assert.equal(result.summary.error_code, 'scan_wait_expired');
  assert.match(result.message.en, /start deadline/);
  assert.match(result.message.de, /Startfrist/);
  let count = 0;
  const delayed = new WolfClient(queueConfig, { fetchImpl: async () => {
    count++;
    return Response.json({ code: 'internal_error' }, { status: 500, headers: { 'Retry-After': '300' } });
  } });
  const uncertain = await runCi({ ...options, client: delayed, budgetMs: 3_900_000 });
  assert.equal(uncertain.exitCode, 2);
  assert.equal(count, 1);
  assert.equal(time.seconds(), 3600);
});

test('bad CI wait limits cannot send a scan, including fractions or exponent notation', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 422 }));
  for (const limit of ['', '0', '-1', '1.5', '1e2', 'NaN', ' 9 ', '3901']) {
    await assert.rejects(cli({ ...ciEnv, WOLF_AGENTS_BUDGET_SECONDS: limit }, () => {}), /ci_configuration_invalid/);
  }
  assert.equal(mock.mock.callCount(), 0);
});

test('CI resumes a known job by GET only, even after expiry, denial, a portal restart or a failed read', async t => {
  clock(t);
  const methods = [];
  let mode = 'waiting';
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    methods.push(init.method);
    if (mode === 'offline') throw new Error('offline');
    if (mode === 'expired') return Response.json({ code: 'job_unavailable' }, { status: 404 });
    if (mode === 'denied') return Response.json({ code: 'unauthenticated' }, { status: 401 });
    return Response.json(mode === 'waiting' ? waiting : { ...waiting, state: 'released', quota_state: 'released', error_code: 'scan_aborted' });
  });
  const first = [], env = { ...ciEnv, WOLF_AGENTS_BUDGET_SECONDS: '1' };
  assert.equal(await cli(env, line => first.push(line)), 2);
  assert.equal(first[1].continuation.job_id, waiting.id);
  for (const [phase, expected] of [['offline', 2], ['expired', 1], ['denied', 1], ['recovered', 1]]) {
    mode = phase;
    const run = [];
    assert.equal(await cli({ ...env, WOLF_AGENTS_RESUME: JSON.stringify(first[1].continuation) }, line => run.push(line)), expected);
    for (const line of run) {
      assert.equal(line.request_key, first[0].request_key);
      assert.equal(line.continuation.job_id, waiting.id);
    }
    assert.equal(run[1].job_id, waiting.id);
    if (mode === 'recovered') assert.equal(run[1].summary.error_code, 'scan_aborted');
    else assert.match(run[1].message.en, /read.*do not start/i);
  }
  assert.equal(methods.filter(method => method === 'POST').length, 1);
});

test('a lost start survives a fresh CI process and a later refusal without claiming a rejection', async t => {
  clock(t);
  const sends = [];
  const attempt = async (mode, continuation) => {
    const client = new WolfClient(queueConfig, { maxRetries: 0, fetchImpl: async (url, init) => {
      sends.push([init.headers['Idempotency-Key'], init.body]);
      if (mode === 'lost') throw new Error('timeout');
      if (mode === 'busy') return Response.json({ code: 'scan_capacity' }, { status: 429, headers: { 'Retry-After': '11' } });
      return Response.json(waiting);
    } });
    return runCi({ ...options, client, budgetMs: 1000, continuation });
  };
  const lost = await attempt('lost');
  assert.equal(lost.exitCode, 2);
  assert.equal(lost.continuation.uncertain, true);
  const busy = await attempt('busy', lost.continuation);
  assert.equal(busy.exitCode, 2);
  assert.equal(busy.error.uncertain, true);
  assert.match(busy.message.de, /unklar/);
  const recovered = await attempt('recovered', busy.continuation);
  assert.equal(recovered.continuation.job_id, waiting.id);
  assert.equal(recovered.continuation.uncertain, false);
  assert.deepEqual(sends, [sends[0], sends[0], sends[0]]);
  const full = await attempt('busy');
  assert.equal(full.error.uncertain, false);
  assert.match(full.message.en, /no new check/i);
  assert.doesNotMatch(full.resume, /already have occurred/i);
});

test('a mismatched, expired or malformed CI continuation cannot fall back to a new POST', async t => {
  let n = 0;
  const client = new WolfClient(queueConfig, { fetchImpl: async () => { n++; return Response.json(waiting); } });
  let before;
  const result = await runCi({ ...options, client, budgetMs: 1000, onPrepared: value => { before = value.continuation; } });
  assert.equal(before.job_id, null);
  assert.equal(before.uncertain, true);
  assert.equal(result.continuation.request_key, before.request_key);
  for (const change of [{ runId: 'other' }, { target: selection.target + '?changed' }, { fresh: false }, { kind: 'api' }]) {
    await assert.rejects(runCi({ ...options, ...change, client, continuation: result.continuation }), /ci_continuation_invalid/);
  }
  for (const continuation of [null, {}, { ...before, job_id: '' }, { ...before, job_id: undefined },
    { ...before, first_attempt_ms: 0 }, { ...before, first_attempt_ms: Date.now() - 7 * 86400_000 }]) {
    await assert.rejects(runCi({ ...options, client, continuation }), /ci_continuation_(invalid|expired)/);
  }
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 422 }));
  for (const raw of ['', 'null', '[]', 'not json', '{"job_id":null}']) {
    await assert.rejects(cli({ ...ciEnv, WOLF_AGENTS_RESUME: raw }, () => {}), /ci_continuation_invalid/);
  }
  assert.equal(mock.mock.callCount(), 0);
  assert.equal(n, 1);
});

test('a failed status read backs off across transport retries and stops on a rate limit', async t => {
  const time = clock(t), calls = [];
  const client = new WolfClient(queueConfig, { fetchImpl: async (url, init) => {
    calls.push([init.method, time.seconds()]);
    if (init.method === 'POST') return Response.json(waiting);
    if (calls.length === 2) throw new Error('offline');
    return Response.json({ code: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '1' } });
  } });
  const result = await runCi({ ...options, client });
  assert.equal(result.exitCode, 2);
  assert.equal(result.job_id, waiting.id);
  assert.equal(result.last_known, true);
  assert.equal(result.continuation.job_id, waiting.id);
  assert.equal(result.error.code, 'rate_limited');
  assert.equal(result.poll_after_seconds, 15);
  assert.deepEqual(calls, [['POST', 0], ['GET', 15], ['GET', 20]]);
});

test('a malformed acceptance or a timed out gateway cannot supply a usable job reference or a certain refusal', async () => {
  for (const response of [
    () => Response.json({ ...waiting, id: [waiting.id] }, { status: 202 }),
    () => Response.json({ code: 'request_failed' }, { status: 408 }),
  ]) {
    const client = new WolfClient(queueConfig, { maxRetries: 0, fetchImpl: response });
    const result = await runCi({ ...options, client, budgetMs: 1000 });
    assert.equal(result.exitCode, 2);
    assert.equal(result.error.uncertain, true);
    assert.equal(result.job_id, undefined);
    assert.equal(result.continuation.job_id, null);
    assert.equal(result.continuation.uncertain, true);
  }
});

test('open CI and assistant responses keep the portal start deadline separate from retry and polling', async t => {
  const time = clock(t);
  for (const [change, pause] of [[{}, 15], [{ queue_state: 'retrying', retry_at: time.at(31) }, 31],
    [{ queue_state: 'running' }, 5], [{ queue_state: undefined, queue_position: undefined }, 5],
    [{ state: 'recovery_held' }, 60]]) {
    const job = { ...waiting, start_by: '2026-12-27T00:58:52.837263Z', ...change };
    const client = new WolfClient(queueConfig, { fetchImpl: async () => Response.json(job) });
    const result = await runCi({ ...options, client, budgetMs: 1000 });
    assert.equal(result.exitCode, 2);
    assert.equal(result.continuation.start_by, undefined);
    for (const data of [result, answerJob(job, 'de'), answerJob(job, 'en')]) {
      assert.equal(data.start_by, job.start_by);
      assert.equal(data.poll_after_seconds, pause);
    }
  }
});

test('unavailable or invalid start deadlines do not introduce a promise or remote text', async t => {
  clock(t);
  for (const start_by of [undefined, null, 3600, '2026-02-31T00:00:00Z', 'hideRemote', { de: 'hideRemote' }]) {
    const job = { ...waiting, start_by };
    const client = new WolfClient(queueConfig, { fetchImpl: async () => Response.json(job) });
    const result = await runCi({ ...options, client, budgetMs: 1000 });
    for (const data of [result, answerJob(job, 'de'), answerJob(job, 'en')]) {
      assert.equal(data.start_by ?? null, null);
      assert.equal(data.queue_position, waiting.queue_position);
      assert.equal(data.poll_after_seconds, 15);
      assert.doesNotMatch(JSON.stringify(data), /hideRemote/);
    }
  }
});

test('only the portal supplies the approximate wait, separately from retry and poll times', async t => {
  const time = clock(t);
  for (const queue_state of ['waiting', 'retrying']) for (const minutes of [1, 4, 60]) {
    const job = { ...waiting, queue_state, retry_at: time.at(31), estimated_wait_minutes: minutes };
    const client = new WolfClient(queueConfig, { fetchImpl: async () => Response.json(job) });
    const result = await runCi({ ...options, client, budgetMs: 1000 });
    assert.equal(result.exitCode, 2);
    for (const locale of ['de', 'en']) {
      const answer = answerJob(job, locale);
      for (const [data, message] of [[answer, answer.queue_message], [result, result.message[locale]]]) {
        assert.equal(data.estimated_wait_minutes, minutes);
        assert.equal(data.queue_position, 7);
        assert.equal(data.poll_after_seconds, queue_state === 'waiting' ? 15 : 31);
        assert.ok(message.includes(locale === 'de' ? `ungefähr ${minutes} ${minutes === 1 ? 'Minute.' : 'Minuten.'}`
          : `approximately ${minutes} ${minutes === 1 ? 'minute.' : 'minutes.'}`));
      }
    }
  }
});

test('missing, corrupt or stale estimates never imply a wait time or alter the position', async t => {
  clock(t);
  for (const value of [undefined, null, false, 0, -1, 61, 1.1, '4', 'hideRemote', [4], { text: 'hideRemote' }]) {
    const job = { ...waiting, estimated_wait_minutes: value, queue_message: 'hideRemote' };
    const client = new WolfClient(queueConfig, { fetchImpl: async () => Response.json(job) });
    const result = await runCi({ ...options, client, budgetMs: 1000 });
    for (const data of [answerJob(job, 'de'), answerJob(job, 'en'), result]) {
      assert.equal(data.estimated_wait_minutes, undefined);
      assert.equal(data.queue_position, 7);
      assert.doesNotMatch(JSON.stringify(data), /hideRemote|ungefähr|approximately/);
    }
  }
  for (const change of [{ queue_state: 'running' }, { queue_position: 0 }, { queue_position: null },
    { state: 'complete' }, { state: 'released' }, { state: 'recovery_held' }]) {
    const job = { ...waiting, estimated_wait_minutes: 4, ...change };
    assert.equal(answerJob(job).estimated_wait_minutes, undefined);
  }
  const client = new WolfClient(queueConfig, { fetchImpl: async (_, init) => init.method === 'POST'
    ? Response.json({ ...waiting, estimated_wait_minutes: 4 })
    : Response.json({ code: 'rate_limited' }, { status: 429 }) });
  const result = await runCi({ ...options, client });
  assert.equal(result.last_known, true);
  assert.equal(result.estimated_wait_minutes, undefined);
  assert.doesNotMatch(JSON.stringify(result.message), /ungefähr|approximately/);
});

test('a full free queue is not an exhausted daily allowance or a second charge', async t => {
  clock(t);
  for (const lost of [false, true]) {
    const calls = [];
    const client = new WolfClient(queueConfig, { fetchImpl: async (_, init) => {
      calls.push(init.headers['Idempotency-Key']);
      if (lost && calls.length === 1) throw new Error('test outage');
      return Response.json({ code: 'free_checks_busy', error: 'hideRemote' }, { status: 429, headers: { 'Retry-After': '10' } });
    } });
    const result = await runCi({ ...options, client });
    assert.equal(result.exitCode, 2);
    assert.equal(result.error.code, 'free_checks_busy');
    assert.equal(result.error.uncertain, lost);
    assert.equal(result.job_id, undefined);
    assert.equal(result.queue_position, undefined);
    assert.equal(calls.length, lost ? 2 : 1);
    assert.ok(calls.every(key => key === result.request_key));
    assert.match(result.message.de, /kostenlos.*10 Sekunden/);
    assert.match(result.message.en, /free check.*10 seconds/);
    assert.doesNotMatch(JSON.stringify(result), /hideRemote|Tageskontingent|daily allowance/);
    if (lost) {
      assert.match(result.message.de, /unklar/);
      assert.doesNotMatch(JSON.stringify(result.message), /zählt nicht|does not count|kein neuer|no new/i);
    } else {
      assert.match(result.message.de, /zählt nicht zum Verbrauch und nicht als kostenloser Versuch/u);
      assert.match(result.message.en, /does not count towards your quota and does not count as a free attempt/u);
    }
  }
});
