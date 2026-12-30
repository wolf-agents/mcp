import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { saveOriginal, sha256 } from '../src/files.mjs';
import { WolfClient } from '../src/client.mjs';

const bytes = Buffer.from('synthetic original document\n');
async function directory(t) {
  const base = await fs.realpath(os.tmpdir()), root = await fs.mkdtemp(path.join(base, 'wolf-mcp-test-'));
  await fs.chmod(root, 0o700); t.after(() => fs.rm(root, { recursive: true, force: true })); return root;
}

test('original writes atomically, verifies bytes/hash, and never overwrites', async t => {
  const root = await directory(t);
  const expected = { bytes: bytes.length, sha256: sha256(bytes) };
  assert.deepEqual(await saveOriginal(root, 'report.pdf', bytes, expected), { filename: 'report.pdf', ...expected });
  assert.deepEqual(await fs.readFile(path.join(root, 'report.pdf')), bytes);
  await assert.rejects(saveOriginal(root, 'report.pdf', Buffer.from('changed')), /download_exists/u);
  await assert.rejects(saveOriginal(root, 'bad-size.pdf', bytes, { bytes: 0 }), /size_mismatch/u);
  await assert.rejects(saveOriginal(root, 'bad-hash.pdf', bytes, { sha256: '0'.repeat(64) }), /hash_mismatch/u);
  assert.deepEqual(await fs.readdir(root), ['report.pdf']);
});

test('traversal, subdirectories, symlinks and writable approved directory fail closed', async t => {
  const root = await directory(t), outside = await directory(t);
  for (const name of ['../escape', '/tmp/escape', 'sub/file.pdf', '.hidden', 'a..pdf', 'a\\file.pdf'])
    await assert.rejects(saveOriginal(root, name, bytes), /filename_invalid/u);
  await fs.writeFile(path.join(outside, 'victim.pdf'), 'untouched');
  await fs.symlink(path.join(outside, 'victim.pdf'), path.join(root, 'symlink.pdf'));
  await assert.rejects(saveOriginal(root, 'symlink.pdf', bytes), /download_exists/u);
  assert.equal(await fs.readFile(path.join(outside, 'victim.pdf'), 'utf8'), 'untouched');
  await fs.symlink(outside, path.join(root, 'directory-link'));
  await assert.rejects(saveOriginal(path.join(root, 'directory-link'), 'file.pdf', bytes), /directory_symlink/u);
  await fs.chmod(root, 0o770);
  await assert.rejects(saveOriginal(root, 'file.pdf', bytes), /directory_writable/u);
});

test('a URL cannot become a final or temporary filename and errors do not repeat it', async t => {
  const root = await directory(t);
  for (const name of ['test.json?hideQuery', 'test.json#hideFragment', 'hideUser:hidePass@host.test', 'https://hideUser@host.test/a']) {
    await assert.rejects(saveOriginal(root, name, async () => assert.fail('requested bytes')),
      error => error.code === 'download_filename_invalid' && !String(error.stack).includes('hide'));
    assert.deepEqual(await fs.readdir(root), []);
  }
});

test('competing writers commit exactly once and clean only their own partials', async t => {
  const root = await directory(t);
  const results = await Promise.allSettled([saveOriginal(root, 'same.pdf', bytes), saveOriginal(root, 'same.pdf', bytes)]);
  assert.equal(results.filter(value => value.status === 'fulfilled').length, 1);
  assert.equal(results.filter(value => value.status === 'rejected')[0].reason.code, 'download_exists');
  assert.deepEqual(await fs.readdir(root), ['same.pdf']);
});

test('concurrent report downloads reserve the local name before requesting any file bytes', async t => {
  const root = await directory(t), id = 'f025cc55-6b91-4972-910b-3e48d5a4a9be';
  const files = [{ name: 'report.pdf', bytes: bytes.length, sha256: sha256(bytes) }];
  const started = Promise.withResolvers(), release = Promise.withResolvers();
  let transfers = 0;
  const fetchImpl = async url => {
    if (url.pathname === '/api/reports/' + id) return Response.json({ id, state: 'ready', files });
    if (++transfers === 1) { started.resolve(); await release.promise; }
    return new Response(bytes);
  };
  const download = () => new WolfClient({
    origin: 'https://portal.example.test', token: 'synthetic-only-token', downloadDirectory: root,
  }, { fetchImpl }).downloadReport({ report_id: id, filename: 'report.pdf', save_as: 'one.pdf' });
  const first = download();
  await Promise.race([started.promise, first]);
  const second = download().finally(release.resolve);
  const [winner, blocked] = await Promise.allSettled([first, second]);
  assert.equal(transfers, 1);
  assert.equal(winner.status, 'fulfilled');
  assert.equal(blocked.reason?.code, 'download_exists');
  assert.deepEqual(await fs.readdir(root), ['one.pdf']);
  assert.deepEqual(await fs.readFile(path.join(root, 'one.pdf')), bytes);
});

test('download uses a constructed same-origin REST path and rejects mismatched bytes', async t => {
  const root = await directory(t), id = 'f025cc55-6b91-4972-910b-3e48d5a4a9be';
  const visited = [];
  const client = new WolfClient({ origin: 'https://portal.example.test', token: 'synthetic-only-token', downloadDirectory: root }, { fetchImpl: async url => {
    visited.push(url.href);
    return url.pathname.endsWith(id) ? new Response(JSON.stringify({ id, state: 'ready', files: [{ name: 'report.pdf', bytes: bytes.length,
      sha256: sha256(bytes), url: 'https://evil.example.test/steal-key' }] })) : new Response(bytes);
  } });
  const result = await client.downloadReport({ report_id: id, filename: 'report.pdf', save_as: 'safe.pdf' });
  assert.equal(result.file.sha256, sha256(bytes));
  assert.deepEqual(visited, [`https://portal.example.test/api/reports/${id}`, `https://portal.example.test/api/reports/${id}/files/report.pdf`]);
  await assert.rejects(saveOriginal(root, 'secret.pdf', Buffer.from('contains synthetic-only-token'), {}, 'synthetic-only-token'), /secret_in_response/u);
});

test('a mixed-case variant UUID selects the same file as its canonical form', async t => {
  const root = await directory(t), id = crypto.randomUUID(), variant = crypto.randomUUID().replace(/^./u, 'a');
  const files = [{ name: 'variant.pdf', bytes: bytes.length, sha256: sha256(bytes) }];
  const client = new WolfClient({ downloadDirectory: root });
  client.request = async path => {
    if (path === `/api/reports/${id}`) return { id, state: 'ready', variants: [{ id: variant, files }] };
    assert.equal(path, `/api/reports/${id}/variants/${variant}/files/variant.pdf`);
    return bytes;
  };
  await client.downloadReport({ report_id: id, variant_id: variant.toUpperCase(), filename: 'variant.pdf' });
  assert.deepEqual(await fs.readFile(path.join(root, 'variant.pdf')), bytes);
});

test('local failures never request original or variant bytes, even when the manifest is available', async t => {
  const root = await directory(t), readOnly = await directory(t), shared = await directory(t);
  const id = 'f025cc55-6b91-4972-910b-3e48d5a4a9be', variant = '5fa82fbb-8744-41bc-8cb1-1b7c034ed2dc';
  const files = [{ name: 'report.pdf', bytes: bytes.length, sha256: sha256(bytes) }];
  const manifest = { id, state: 'ready', files, variants: [{ id: variant, files }] };
  await fs.writeFile(path.join(root, 'taken.pdf'), 'keep');
  await fs.symlink(path.join(root, 'missing.pdf'), path.join(root, 'link.pdf'));
  await fs.symlink(readOnly, path.join(root, 'alias'));
  await fs.chmod(shared, 0o750);
  await fs.chmod(readOnly, 0o500);
  let downloads = 0;
  const fetchImpl = async url => {
    if (url.pathname === `/api/reports/${id}`) return Response.json(manifest);
    downloads++; return new Response(bytes);
  };
  const attempt = (downloadDirectory, save_as, variant_id) => new WolfClient({
    origin: 'https://portal.example.test', token: 'synthetic-only-token', downloadDirectory,
  }, { fetchImpl }).downloadReport({ report_id: id, filename: 'report.pdf', save_as, variant_id });
  for (const [dir, name] of [[undefined, 'new.pdf'], [path.join(root, 'missing'), 'new.pdf'], [root, 'taken.pdf'],
    [root, 'link.pdf'], [path.join(root, 'alias'), 'new.pdf'], [root, '../away.pdf'], [shared, 'new.pdf'], [readOnly, 'new.pdf']]) {
    await assert.rejects(attempt(dir, name), /download_/u);
    assert.equal(downloads, 0, name);
  }
  // A local space check has to use the size of the selected manifest entry.
  const space = t.mock.method(fs, 'statfs', async () => ({ bsize: 1n, bavail: BigInt(bytes.length - 1) }));
  await assert.rejects(attempt(root, 'variant.pdf', variant), /download_space_insufficient/u);
  assert.equal(downloads, 0);
  space.mock.restore();
  assert.deepEqual((await fs.readdir(root)).sort(), ['alias', 'link.pdf', 'taken.pdf']);
  assert.equal(await fs.readFile(path.join(root, 'taken.pdf'), 'utf8'), 'keep');
  const saved = await attempt(root, 'variant.pdf', variant);
  assert.equal(saved.file.sha256, sha256(bytes));
  assert.equal(downloads, 1);
});

test('a mismatched job, result or report ID cannot supply a download', async t => {
  const root = await directory(t), id = 'f025cc55-6b91-4972-910b-3e48d5a4a9be', other = '5fa82fbb-8744-41bc-8cb1-1b7c034ed2dc';
  const raw = { id, kind: 'email', target: 'owned.example.test', json: '{}', digest: sha256('{}') };
  let downloads = 0;
  for (const [jobId, result] of [[other, { ...raw, id: other }], [id, { ...raw, id: other }],
    [id, { ...raw, target: 'other.example.test' }], [id, { ...raw, kind: 'api' }]]) {
    const client = new WolfClient({ origin: 'https://portal.example.test', token: 'synthetic-only-token', downloadDirectory: root },
      { fetchImpl: async url => {
        if (url.pathname === `/api/jobs/${id}`) return Response.json({ id: jobId, target: raw.target, kind: raw.kind, state: 'complete', result });
        if (url.pathname === `/api/reports/${id}`) return Response.json({ id: other, state: 'ready',
          files: [{ name: 'report.pdf', bytes: bytes.length, sha256: sha256(bytes) }] });
        downloads++; return new Response(bytes);
      } });
    await assert.rejects(client.saveRawJob(id, 'raw.json'), /response_contract_invalid/u);
    await assert.rejects(client.downloadReport({ report_id: id, filename: 'report.pdf', save_as: 'original.pdf' }), /response_contract_invalid/u);
  }
  assert.equal(downloads, 0);
  assert.deepEqual(await fs.readdir(root), []);
});

test('a late conflict or interrupted file transfer never replaces a file or leaves a partial', async t => {
  const root = await directory(t), id = 'f025cc55-6b91-4972-910b-3e48d5a4a9be';
  const files = [{ name: 'report.pdf', bytes: bytes.length, sha256: sha256(bytes) }];
  let calls = 0;
  const client = new WolfClient({ origin: 'https://portal.example.test', token: 'synthetic-only-token', downloadDirectory: root },
    { maxRetries: 0, fetchImpl: async url => {
      if (url.pathname.endsWith(id)) return Response.json({ id, state: 'ready', files });
      if (++calls === 1) throw new Error('transfer interrupted');
      if (calls === 2) return new Response(Buffer.from('short'));
      await fs.writeFile(path.join(root, 'local.pdf'), 'concurrent writer');
      return new Response(bytes);
    } });
  const request = { report_id: id, filename: 'report.pdf', save_as: 'local.pdf' };
  for (const error of [/transport_unavailable/u, /download_size_mismatch/u, /download_exists/u])
    await assert.rejects(client.downloadReport(request), error);
  assert.deepEqual(await fs.readdir(root), ['local.pdf']);
  assert.equal(await fs.readFile(path.join(root, 'local.pdf'), 'utf8'), 'concurrent writer');
});
