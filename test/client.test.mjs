import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { WolfClient, WolfError, publicError } from '../src/client.mjs';
import { configuration } from '../src/config.mjs';
import { runCi, ciIdentity } from '../src/ci.mjs';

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
  await assert.rejects(timeoutClient.startScan(args), error => error.temporary && error.uncertain);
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
  const result = await runCi({ client, runId: 'night-1002', kind: 'web', target: args.target, budgetMs: 1 });
  assert.equal(result.outcome, 'open'); assert.equal(result.job_id, id); assert.equal(result.exitCode, 2); assert.equal(count, 1);
});

test('recovery-held jobs remain open and cannot pass CI', async () => {
  const client = new WolfClient(config, { fetchImpl: async () => json({ id, state: 'recovery_held' }, { status: 202 }) });
  const result = await runCi({ client, runId: 'recovery-001', kind: 'web', target: args.target, budgetMs: 1 });
  assert.equal(result.exitCode, 2); assert.equal(result.outcome, 'open'); assert.equal(result.job_id, id);
});
