import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';
import { inspectTarball, sensitiveFindings } from '../scripts/tarball.mjs';
import { applyDecisions, contextProblems, decisionState, documentationProblems, loadPublication, packageRoot, publishedProblems, sourceProblems, tarballProblems } from '../scripts/release-check.mjs';
import { accept } from '../scripts/acceptance.mjs';
import { acceptFromRegistryFixture } from '../scripts/registry-fixture.mjs';

const run = promisify(execFile);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const commit = 'a'.repeat(40);
const version = (await loadPublication()).package.version;

function entry(name, data = Buffer.from('x'), { type = '0', mode = 0o644, linkname = '', corrupt = false } = {}) {
  const header = Buffer.alloc(512), octal = (value, length) => `${value.toString(8).padStart(length - 1, '0')}\0`;
  header.write(name, 0, 100); header.write(octal(mode, 8), 100); header.write(octal(0, 8), 108); header.write(octal(0, 8), 116);
  header.write(octal(data.length, 12), 124); header.write(octal(0, 12), 136); header.write(' '.repeat(8), 148);
  header.write(type, 156); header.write(linkname, 157); header.write('ustar\0', 257); header.write('00', 263);
  let sum = 0; for (const byte of header) sum += byte;
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  if (corrupt) header[0] ^= 1;
  const body = Buffer.alloc(Math.ceil(data.length / 512) * 512); data.copy(body);
  return Buffer.concat([header, body]);
}
const archive = (...entries) => gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));
const pax = record => { const text = ` ${record}\n`; let length = text.length; length += String(length + String(length).length).length; return Buffer.from(`${length}${text}`); };
const code = (bytes, options) => { try { inspectTarball(bytes, options); return 'accepted'; } catch (error) { return error.code; } };

async function temporary(t, prefix) {
  const directory = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), prefix));
  t.after(() => fs.rm(directory, { recursive: true, force: true })); return directory;
}
async function pack(root, destination) {
  const [packed] = JSON.parse((await run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', destination], { cwd: root })).stdout);
  const file = path.join(destination, packed.filename);
  return { file, report: inspectTarball(await fs.readFile(file)) };
}
// A self-contained copy: the package files, release metadata and scripts, never node_modules.
async function copyPackage(t) {
  const root = await temporary(t, 'wolf-mcp-release-'), publication = await loadPublication();
  for (const file of [...publication.package.files, 'RELEASING.md', 'package-lock.json', 'release/publication.json', 'scripts/tarball.mjs', 'scripts/release-check.mjs', 'scripts/acceptance.mjs']) {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.copyFile(path.join(packageRoot, file), path.join(root, file));
    await fs.chmod(path.join(root, file), (await fs.stat(path.join(packageRoot, file))).mode & 0o777);
  }
  return root;
}
const decided = (publication, licenseText) => ({ ...publication, decisions: {
  license: { status: 'decided', spdx: 'MIT', license_sha256: sha256(licenseText), reference: 'synthetic test decision' },
  repository: { status: 'decided', url: 'https://github.com/example-owner/example-repo', reference: 'synthetic test decision' },
  npm_owner: { status: 'decided', account: 'wolf-agents', reference: 'synthetic test decision' },
  mcp_registry: { status: 'declined', mcp_name: null, reference: 'synthetic test decision' } } });
const pendingPublication = publication => ({ ...publication, decisions: {
  license: { status: 'pending', spdx: null, license_sha256: null, reference: null },
  repository: { status: 'pending', url: null, reference: null },
  npm_owner: { status: 'pending', account: null, reference: null },
  mcp_registry: { status: 'pending', mcp_name: null, reference: null } } });
const releaseEnv = { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REPOSITORY: 'example-owner/example-repo',
  GITHUB_REF: `refs/tags/v${version}`, GITHUB_SHA: commit, GITHUB_WORKFLOW_REF: `example-owner/example-repo/.github/workflows/publish.yml@refs/tags/v${version}` };

test('tarball reader accepts only regular files below package/ and rejects escapes, links and tampering', () => {
  const valid = inspectTarball(archive(entry('package/package.json', Buffer.from('{}')), entry('package/bin/a.mjs', Buffer.from('a'), { mode: 0o755 })));
  assert.deepEqual(valid.entries.map(item => [item.path, item.mode]), [['bin/a.mjs', '755'], ['package.json', '644']]);
  assert.equal(valid.tar.sha256.length, 64); assert.match(valid.tgz.integrity, /^sha512-/u);
  const cases = {
    tar_entry_type_rejected: [archive(entry('package/link', Buffer.alloc(0), { type: '2', linkname: '/etc/passwd' })),
      archive(entry('package/hard', Buffer.alloc(0), { type: '1', linkname: 'package/package.json' }))],
    tar_path_rejected: [archive(entry('../escape')), archive(entry('package/../escape')), archive(entry('/etc/passwd')),
      archive(entry('other/file')), archive(entry('package//double')), archive(entry('x', Buffer.from(pax('path=package/../../evil')), { type: 'x' }), entry('package/ok'))],
    tar_duplicate_path: [archive(entry('package/README.md'), entry('package/readme.md'))],
    tar_checksum_invalid: [archive(entry('package/a', Buffer.from('a'), { corrupt: true }))],
    tar_mode_rejected: [archive(entry('package/setuid', Buffer.from('a'), { mode: 0o4755 })), archive(entry('package/world', Buffer.from('a'), { mode: 0o666 }))],
    gzip_invalid: [Buffer.from('not a gzip stream at all'), archive(entry('package/big', Buffer.alloc(4096)))],
    tar_trailer_invalid: [gzipSync(Buffer.concat([entry('package/a'), Buffer.alloc(512), entry('package/hidden')]))],
  };
  for (const [expected, archives] of Object.entries(cases))
    for (const bytes of archives) assert.equal(code(bytes, expected === 'gzip_invalid' ? { maxUncompressed: 2048 } : undefined), expected);
});

test('sensitive content markers flag secrets, local paths and foreign addresses but not reserved synthetic names', () => {
  // Markers are assembled at runtime so this exported source file never contains them literally.
  const file = (name, ...parts) => ({ path: name, data: Buffer.from(parts.join('')) });
  const findings = sensitiveFindings([file('a.md', 'see /', 'Users/someone/project/file'), file('b.md', 'token npm', '_', 'A1'.repeat(18)),
    file('c.md', '-----BEGIN OPENSSH ', 'PRIVATE KEY-----'), file('d.md', 'mail someone', '@gmail.com'), file('.env', 'X=1'),
    file('e.md', 'security@wolf-agents.com info@wolf-agents.com user:pass@portal.example.test /var/', 'folders/x/T/'),
    file('f.md', 'host 10.', '20.30.40 and C:', '\\Users\\someone'), file('g.md', 'see https:/', '/unlisted-host.net/x and https://docs.github.com/y http://127.0.0.1:9/'),
    file('h.md', 'an address with http://. Another one')]);
  assert.deepEqual(findings.map(item => `${item.path}:${item.rule}`), ['a.md:local_user_path', 'b.md:npm_token', 'c.md:private_key',
    'd.md:email_address', '.env:file_name', 'e.md:local_temp_path', 'f.md:local_user_path', 'f.md:private_network_address', 'g.md:url_host']);
});

test('candidate tarball equals the current source tree', async t => {
  const publication = await loadPublication(), destination = await temporary(t, 'wolf-mcp-pack-');
  const { report } = await pack(packageRoot, destination);
  assert.deepEqual(await sourceProblems(packageRoot, publication), []);
  assert.deepEqual(await tarballProblems(packageRoot, publication, report), []);
  assert.deepEqual(report.entries.map(item => item.path), [...publication.package.files].sort());
});

test('documentation preserves language navigation and rejects broken or unpackaged relative links', async t => {
  const root = await copyPackage(t), publication = await loadPublication(root);
  assert.deepEqual(await documentationProblems(root, publication), []);
  const readme = path.join(root, 'README.md'), original = await fs.readFile(readme, 'utf8');
  await fs.writeFile(readme, `${original}\n[Missing](missing.md)\n[Source only](package-lock.json)\n`);
  const problems = await documentationProblems(root, publication);
  assert.ok(problems.includes('documentation_link_missing:README.md:missing.md'));
  assert.ok(problems.includes('documentation_link_not_packaged:README.md:package-lock.json'));
  await fs.writeFile(readme, original);
  await fs.writeFile(path.join(root, 'README.en.md'), '# English\n\nThe documentation has moved.\n');
  assert.deepEqual(await documentationProblems(root, publication), [
    'documentation_language_link_missing:README.en.md:README.md',
    'documentation_language_link_missing:README.en.md:README.de.md',
  ]);
});

test('registry installation recipes select the documented version even when prose mentions other releases', async t => {
  const root = await copyPackage(t), publication = await loadPublication(root);
  for (const document of ['README.md', 'README.de.md', 'examples/CI.md']) {
    const file = path.join(root, document), original = await fs.readFile(file, 'utf8');
    await fs.appendFile(file, `\nEarlier release: ${publication.package.name}@1.0.1\n`);
    assert.deepEqual(await sourceProblems(root, publication), []);
    for (const wrong of ['1.0.1', 'latest', '']) {
      const changed = original.split('\n').map(line => /\bnpm\s+install\b/u.test(line)
        ? line.replace(`${publication.package.name}@${publication.package.version}`, `${publication.package.name}${wrong ? `@${wrong}` : ''}`) : line).join('\n');
      await fs.writeFile(file, changed);
      assert.ok((await sourceProblems(root, publication)).includes(`install_reference_version_mismatch:${document}`), `${document}: ${wrong || 'unpinned'}`);
    }
    await fs.writeFile(file, original);
  }
});

test('registry installer excludes development packages and detects a published development shrinkwrap', async t => {
  const root = await copyPackage(t), destination = await temporary(t, 'wolf-mcp-registry-pack-');
  const candidate = await pack(root, destination);
  const accepted = await acceptFromRegistryFixture({ tarball: candidate.file });
  assert.equal(accepted.ok, true, JSON.stringify(accepted.checks.filter(check => !check.ok)));
  assert.equal(accepted.install_source, 'loopback_registry_fixture');
  // Reproduce the real npm 11 failure: registry metadata advertises the actual
  // tarball's shrinkwrap, so npm follows the registry path instead of a file install.
  await fs.copyFile(path.join(root, 'package-lock.json'), path.join(root, 'npm-shrinkwrap.json'));
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  manifest.files.push('npm-shrinkwrap.json');
  await fs.writeFile(path.join(root, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const bad = await pack(root, destination);
  assert.ok(bad.report.entries.some(entry => entry.path === 'npm-shrinkwrap.json'));
  const rejected = await acceptFromRegistryFixture({ tarball: bad.file });
  assert.equal(rejected.ok, false);
  assert.ok(rejected.checks.some(check => check.id === 'dev_dependency_absent:@modelcontextprotocol/client' && !check.ok));
  assert.ok(rejected.checks.some(check => check.id === 'installed_dependency_inventory_matches_reference' && !check.ok));
  assert.ok(rejected.registry_fixture.metadata > 0 && rejected.registry_fixture.tarball > 0);
});

test('pending owner decisions block release and published modes, even without a private flag', async t => {
  const root = await copyPackage(t), destination = await temporary(t, 'wolf-mcp-pack-');
  const publication = pendingPublication(await loadPublication(root));
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  manifest.private = true; manifest.license = 'UNLICENSED';
  for (const key of ['repository', 'homepage', 'mcpName']) delete manifest[key];
  const lock = JSON.parse(await fs.readFile(path.join(root, 'package-lock.json'), 'utf8'));
  lock.packages[''].license = 'UNLICENSED';
  await fs.writeFile(path.join(root, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await fs.writeFile(path.join(root, 'package-lock.json'), `${JSON.stringify(lock, null, 2)}\n`);
  const { report } = await pack(root, destination);
  assert.deepEqual(await sourceProblems(root, publication), []);
  assert.deepEqual(decisionState(publication).pending, ['license', 'repository', 'npm_owner', 'mcp_registry']);
  const release = await sourceProblems(root, publication, { release: true });
  for (const problem of ['decision_pending:license', 'decision_pending:repository', 'decision_pending:npm_owner', 'decision_pending:mcp_registry', 'private_flag_present'])
    assert.ok(release.includes(problem), problem);
  const context = contextProblems(releaseEnv, publication, report, { name: publication.package.name, version: publication.package.version,
    commit, tarSha256: report.tar.sha256, npmVersion: '11.19.1' });
  assert.deepEqual(context, ['context_repository_mismatch', 'context_workflow_mismatch']);
  const pending = ['decision_pending:license', 'decision_pending:repository', 'decision_pending:npm_owner', 'decision_pending:mcp_registry'];
  assert.deepEqual(publishedProblems(publication, report, { tarSha256: report.tar.sha256 }), ['private_flag_present', ...pending]);
  // Review finding: removing only "private" by hand must not pass the last check before `npm stage approve`.
  const unprivate = { ...report, entries: report.entries.map(item => item.path !== 'package.json' ? item
    : { ...item, data: Buffer.from(JSON.stringify({ ...JSON.parse(item.data.toString('utf8')), private: undefined })) }) };
  assert.deepEqual(publishedProblems(publication, unprivate, { tarSha256: report.tar.sha256 }), pending);
});

test('recorded decisions are applied centrally; release mode then binds name, version, tag, commit, workflow and content', async t => {
  const root = await copyPackage(t), destination = await temporary(t, 'wolf-mcp-pack-'), licenseText = Buffer.from('SYNTHETIC TEST LICENSE TEXT\n');
  const publication = decided(await loadPublication(root), licenseText);
  await assert.rejects(applyDecisions(root, publication, Buffer.from('other text')), /license_file_hash_mismatch/u);
  await assert.rejects(applyDecisions(root, pendingPublication(publication), licenseText), /decisions_incomplete/u);
  const manifest = await applyDecisions(root, publication, licenseText);
  assert.equal(manifest.private, undefined); assert.equal(manifest.license, 'MIT'); assert.equal(manifest.mcpName, undefined);
  assert.deepEqual(manifest.repository, { type: 'git', url: 'git+https://github.com/example-owner/example-repo.git' });
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'package-lock.json'), 'utf8')).packages[''].license, 'MIT');
  assert.deepEqual(await sourceProblems(root, publication, { release: true }), []);
  const { report } = await pack(root, destination);
  assert.deepEqual(await tarballProblems(root, publication, report), []);
  const expected = { name: '@wolf-agents/mcp', version, commit, tarSha256: report.tar.sha256, npmVersion: '11.19.1' };
  assert.deepEqual(contextProblems(releaseEnv, publication, report, expected), []);
  const rejected = (env, change) => contextProblems({ ...releaseEnv, ...env }, publication, report, { ...expected, ...change });
  assert.deepEqual(rejected({}, { name: '@wolf-agents/other' }), ['expected_name_mismatch']);
  assert.deepEqual(rejected({}, { version: '0.0.0' }), ['expected_version_mismatch']);
  assert.deepEqual(rejected({ GITHUB_SHA: 'b'.repeat(40) }, {}), ['context_commit_mismatch']);
  assert.deepEqual(rejected({}, { commit: 'main' }), ['expected_commit_invalid', 'context_commit_mismatch']);
  assert.deepEqual(rejected({}, { tarSha256: 'c'.repeat(64) }), ['expected_tar_sha256_mismatch']);
  assert.deepEqual(rejected({ GITHUB_REF: 'refs/heads/main', GITHUB_WORKFLOW_REF: 'example-owner/example-repo/.github/workflows/publish.yml@refs/heads/main' }, {}),
    ['context_ref_not_release_tag', 'context_workflow_mismatch']);
  assert.deepEqual(rejected({ GITHUB_REPOSITORY: 'someone/fork' }, {}), ['context_repository_mismatch']);
  assert.deepEqual(rejected({ GITHUB_WORKFLOW_REF: `example-owner/example-repo/.github/workflows/ci.yml@refs/tags/v${version}` }, {}), ['context_workflow_mismatch']);
  assert.deepEqual(rejected({ GITHUB_EVENT_NAME: 'push' }, {}), ['context_not_manual_actions_run']);
  assert.deepEqual(rejected({ GITHUB_ACTIONS: undefined }, {}), ['context_not_manual_actions_run']);
  assert.deepEqual(rejected({}, { npmVersion: '11.14.0' }), ['npm_version_unsupported']);
  assert.deepEqual(rejected({}, { npmVersion: '12.2.0' }), ['npm_version_unsupported']);
  // The staged or registry tarball must be exactly the approved content.
  const approved = { integrity: report.tgz.integrity, tarSha256: report.tar.sha256 };
  assert.deepEqual(publishedProblems(publication, report, approved), []);
  assert.deepEqual(publishedProblems(publication, report, { ...approved, integrity: 'sha512-other' }), ['published_integrity_mismatch']);
  assert.deepEqual(publishedProblems(publication, report, { ...approved, tarSha256: 'd'.repeat(64) }), ['published_content_mismatch']);
  assert.deepEqual(publishedProblems(publication, report, { ...approved, version: '0.0.0' }), ['published_expected_identity_mismatch']);
  const otherLicense = { ...publication, decisions: { ...publication.decisions, license: { ...publication.decisions.license, spdx: 'Apache-2.0' } } };
  assert.deepEqual(publishedProblems(otherLicense, report, approved), ['decided_license_mismatch']);
  const reopened = { ...publication, decisions: { ...publication.decisions, license: { status: 'pending', spdx: null, license_sha256: null, reference: null } } };
  const reopenedProblems = await sourceProblems(root, reopened, { release: true });
  for (const problem of ['decision_pending:license', 'pending_decisions_require_private_package', 'pending_decisions_metadata_present']) assert.ok(reopenedProblems.includes(problem), problem);
  await fs.writeFile(path.join(root, 'src/config.mjs'), `${await fs.readFile(path.join(root, 'src/config.mjs'), 'utf8')}\n// changed after packing\n`);
  assert.deepEqual(await tarballProblems(root, publication, report), ['tarball_source_mismatch:src/config.mjs']);
  // Review finding: a hand-edited LICENSE after `apply` fails candidate mode, not only release mode.
  await fs.writeFile(path.join(root, 'LICENSE'), 'edited by hand\n');
  assert.deepEqual(await sourceProblems(root, publication), ['decided_license_file_mismatch']);
});

test('invalid recorded decisions are rejected instead of being published', async () => {
  const publication = decided(await loadPublication(), Buffer.from('x'));
  const variant = (name, change) => decisionState({ ...publication, decisions: { ...publication.decisions, [name]: { ...publication.decisions[name], ...change } } }).problems;
  assert.deepEqual(variant('license', { spdx: 'UNLICENSED' }), ['decision_license_invalid']);
  assert.deepEqual(variant('repository', { url: 'https://gitlab.example/example/repo' }), ['decision_repository_invalid']);
  assert.deepEqual(variant('npm_owner', { account: 'someone-else' }), ['decision_npm_owner_invalid']);
  assert.deepEqual(variant('mcp_registry', { status: 'decided', mcp_name: 'io.github.other-owner/mcp' }), ['decision_mcp_registry_invalid']);
  assert.deepEqual(variant('mcp_registry', { status: 'decided', mcp_name: 'com.wolf-agents/mcp' }), []);
  assert.deepEqual(variant('license', { reference: '' }), ['decision_license_reference_required']);
});

test('published CLI rejects malformed decisions and simultaneous metadata mismatches with real tarball bytes', async t => {
  const root = await copyPackage(t), destination = await temporary(t, 'wolf-mcp-pack-');
  const licenseText = Buffer.from('SYNTHETIC TEST LICENSE TEXT\n');
  const publication = decided(await loadPublication(root), licenseText);
  await applyDecisions(root, publication, licenseText);
  const { file, report } = await pack(root, destination);
  const approved = { integrity: report.tgz.integrity, tarSha256: report.tar.sha256 };
  const cases = [
    ['valid', publication, true],
    ['wrong_license', { ...publication, decisions: { ...publication.decisions,
      license: { ...publication.decisions.license, spdx: 'Apache-2.0' } } }, false],
    ...[null, '', [], {}].map(reference => ['invalid_reference', { ...publication, decisions: { ...publication.decisions,
      license: { ...publication.decisions.license, reference } } }, false]),
    ['wrong_license_and_reference', { ...publication, decisions: { ...publication.decisions,
      license: { ...publication.decisions.license, spdx: 'Apache-2.0', reference: null } } }, false],
    ['wrong_repository_and_reference', { ...publication, decisions: { ...publication.decisions,
      repository: { ...publication.decisions.repository, url: 'https://github.com/other-owner/other-repo', reference: null } } }, false],
    ['missing_decisions', { ...publication, decisions: {} }, false],
    ['wrong_schema', { ...publication, schema: 'unknown' }, false],
  ];
  for (const [name, record, accepted] of cases) {
    assert.equal(publishedProblems(record, report, approved).length === 0, accepted, name);
    await fs.writeFile(path.join(root, 'release/publication.json'), `${JSON.stringify(record, null, 2)}\n`);
    // root is canonical on macOS: /var aliases must not skip the module entrypoint.
    const result = await run(process.execPath, [path.join(root, 'scripts/release-check.mjs'), 'published',
      '--tarball', file, '--integrity', approved.integrity, '--expect-tar-sha256', approved.tarSha256], { cwd: root })
      .then(value => ({ ...value, exit: 0 }), error => ({ stdout: error.stdout, stderr: error.stderr, exit: error.code }));
    assert.equal(result.exit, accepted ? 0 : 1, name);
    assert.equal(result.stderr, '', name);
    const output = JSON.parse(result.stdout);
    assert.equal(output.mode, 'published', name);
    assert.equal(output.ok, accepted, name);
    assert.equal(output.problems.length === 0, accepted, name);
  }
});

test('unexpected packed files fail the exact allowlist', async t => {
  const root = await copyPackage(t), destination = await temporary(t, 'wolf-mcp-pack-'), publication = await loadPublication(root);
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  await fs.writeFile(path.join(root, 'notes.txt'), 'internal notes');
  await fs.writeFile(path.join(root, 'package.json'), `${JSON.stringify({ ...manifest, files: [...manifest.files, 'notes.txt'] }, null, 2)}\n`);
  const { report } = await pack(root, destination);
  assert.deepEqual(await tarballProblems(root, publication, report), ['tarball_unexpected:notes.txt']);
});

test('fresh-install acceptance passes the candidate and detects a server that pollutes stdout', async t => {
  const destination = await temporary(t, 'wolf-mcp-pack-'), { file } = await pack(packageRoot, destination);
  const clean = await accept({ tarball: file });
  assert.equal(clean.ok, true, JSON.stringify(clean.checks.filter(item => !item.ok)));
  assert.equal(clean.package.private, JSON.parse(await fs.readFile(path.join(packageRoot, 'package.json'), 'utf8')).private === true);
  const root = await copyPackage(t), noisy = await temporary(t, 'wolf-mcp-pack-');
  const entryFile = path.join(root, 'bin/mcp.mjs');
  const quiet = await fs.readFile(entryFile, 'utf8');
  // Inject the same noise immediately after the shebang, independent of the import list.
  const loud = quiet.replace(/^#![^\n]*\n/u, line => line + "process.stdout.write('not protocol\\n');\n");
  assert.notEqual(loud, quiet);
  await fs.writeFile(entryFile, loud);
  const polluted = await accept({ tarball: (await pack(root, noisy)).file });
  assert.equal(polluted.ok, false);
  // Every check that relies on a clean protocol channel fails; nothing else does.
  assert.deepEqual(polluted.checks.filter(item => !item.ok).map(item => item.id), ['stdout_is_protocol_only',
    'mcp_configuration_error:missing_key', 'mcp_configuration_error:plain_http_without_lab', 'mcp_configuration_error:tls_verification_disabled']);
});

// Monorepo layout first, then the exported layout (see release/export.json "move").
async function firstExisting(...files) {
  for (const file of files) { const text = await fs.readFile(path.join(packageRoot, file), 'utf8').catch(() => undefined); if (text !== undefined) return text; }
  throw new Error(`missing:${files.join('|')}`);
}

test('publish template stays manual-only; OIDC only in the protected stage job, which runs no repository code', async () => {
  const text = await firstExisting('release/github/publish.yml.example', 'release/publish.yml.example');
  const triggers = text.slice(text.indexOf('\non:\n'), text.indexOf('\npermissions:'));
  assert.match(triggers, /^ {2}workflow_dispatch:$/mu);
  assert.doesNotMatch(triggers, /^ {2}(?:push|pull_request|pull_request_target|schedule|workflow_run|workflow_call|release|issue_comment):/mu);
  assert.match(text, /^permissions: \{\}$/mu);
  const jobs = Object.fromEntries(text.slice(text.indexOf('\njobs:\n')).split(/\n(?= {2}[a-z][a-z0-9_-]*:\n)/u).slice(1)
    .map(block => [/^ {2}([a-z0-9_-]+):/u.exec(block)[1], block]));
  assert.deepEqual(Object.keys(jobs), ['verify', 'stage']);
  assert.equal(text.match(/id-token: write/gu).length, 1);
  assert.match(jobs.stage, /^ {4}environment: npm-publish$/mu);
  assert.match(jobs.stage, /id-token: write/u);
  assert.doesNotMatch(jobs.stage, /actions\/checkout|npm (?:ci|install|test|run)\b|node scripts\//u);
  assert.match(jobs.stage, /npm stage publish/u);
  for (const line of text.split('\n')) if (!line.trimStart().startsWith('#')) assert.doesNotMatch(line, /\bnpm publish\b/u);
  assert.match(jobs.stage, /EXPECTED_TAR_SHA256: \$\{\{ inputs\.expected_tar_sha256 \}\}/u);
  assert.ok(jobs.verify.indexOf('npm pack') < jobs.verify.indexOf('npm ci'), 'pack and guard run before dependency code');
  for (const line of text.split('\n').filter(item => item.includes('${{ inputs.'))) assert.match(line, /^ +[A-Z0-9_]+: \$\{\{ inputs\.[a-z0-9_]+ \}\}$/u);
  for (const [, action] of text.matchAll(/uses: (\S+)/gu)) assert.match(action, /@[0-9a-f]{40}$/u);
  const validation = await firstExisting('release/github/ci.yml', '.github/workflows/ci.yml');
  assert.doesNotMatch(validation, /id-token|npm (?:stage )?publish|NODE_AUTH_TOKEN|secrets\.|workflow_dispatch/u);
  assert.match(validation, /^permissions:\n {2}contents: read$/mu);
});
