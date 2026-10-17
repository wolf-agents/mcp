import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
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

test('competing writers commit exactly once and clean only their own partials', async t => {
  const root = await directory(t);
  const results = await Promise.allSettled([saveOriginal(root, 'same.pdf', bytes), saveOriginal(root, 'same.pdf', bytes)]);
  assert.equal(results.filter(value => value.status === 'fulfilled').length, 1);
  assert.equal(results.filter(value => value.status === 'rejected')[0].reason.code, 'download_exists');
  assert.deepEqual(await fs.readdir(root), ['same.pdf']);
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
