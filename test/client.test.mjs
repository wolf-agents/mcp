import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { WolfClient, WolfError, publicError } from '../src/client.mjs';
import { configuration } from '../src/config.mjs';
import { runCi, ciIdentity, cli } from '../src/ci.mjs';
import { summarizeJob } from '../src/summary.mjs';

const config = { origin: 'https://portal.example.test', token: 'synthetic-secret-key-only' };
const id = '7f994a7e-c43b-47cf-83ef-551e046c4c90';
const args = { request_key: 'same-logical-request-001', kind: 'web', target: 'https://owned.example.test/', fresh: true };
const json = (value, init) => new Response(JSON.stringify(value), { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });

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
