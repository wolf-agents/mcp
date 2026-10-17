#!/usr/bin/env node
// Exercise the real npm registry installer before publication. Only this
// package's metadata/tarball comes from loopback; dependencies use npm's registry.
// This is a packaging regression, never a substitute for post-publish acceptance.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { accept } from './acceptance.mjs';
import { inspectTarball } from './tarball.mjs';

export async function acceptFromRegistryFixture(options) {
  const bytes = await fs.readFile(options.tarball), archive = inspectTarball(bytes);
  const manifest = JSON.parse(archive.entries.find(entry => entry.path === 'package.json').data.toString('utf8'));
  if (manifest.name !== '@wolf-agents/mcp') throw new Error('fixture_package_mismatch');
  const control = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'wolf-registry-fixture-'));
  const requests = { metadata: 0, tarball: 0, unexpected: 0, authenticated: 0 };
  let origin;
  const server = createServer((req, res) => {
    const json = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (req.headers.authorization) { requests.authenticated++; json(401, { error: 'fixture_requires_anonymous_install' }); return; }
    let route; try { route = decodeURIComponent(req.url); } catch { json(400, { error: 'invalid_path' }); return; }
    if (req.method === 'GET' && route === `/${manifest.name}`) {
      requests.metadata++;
      json(200, { name: manifest.name, 'dist-tags': { latest: manifest.version }, versions: { [manifest.version]: {
        ...manifest, _id: `${manifest.name}@${manifest.version}`,
        _hasShrinkwrap: archive.entries.some(entry => entry.path === 'npm-shrinkwrap.json'),
        dist: { tarball: `${origin}/package.tgz`, integrity: archive.tgz.integrity,
          shasum: createHash('sha1').update(bytes).digest('hex') },
      } } });
    } else if (req.method === 'GET' && route === '/package.tgz') {
      requests.tarball++; res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); res.end(bytes);
    } else { requests.unexpected++; json(404, { error: 'not_found' }); }
  });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
    const userconfig = path.join(control, 'npmrc'), globalconfig = path.join(control, 'global-npmrc');
    await fs.writeFile(userconfig, `registry=https://registry.npmjs.org/\n@wolf-agents:registry=${origin}/\n`, { mode: 0o600 });
    await fs.writeFile(globalconfig, '', { mode: 0o600 });
    const report = await accept({ ...options, installSpec: `${manifest.name}@${manifest.version}`, npmEnv: {
      NPM_CONFIG_USERCONFIG: userconfig, NPM_CONFIG_GLOBALCONFIG: globalconfig,
      NPM_CONFIG_CACHE: path.join(control, 'empty-cache'), NPM_CONFIG_UPDATE_NOTIFIER: 'false', NPM_CONFIG_LOGS_MAX: '0',
    } });
    report.checks.push({ id: 'loopback_registry_installer_used_without_credentials',
      ok: requests.metadata > 0 && requests.tarball > 0 && requests.unexpected === 0 && requests.authenticated === 0 });
    return { ...report, ok: report.checks.every(check => check.ok), install_source: 'loopback_registry_fixture', registry_fixture: requests };
  } finally {
    server.closeAllConnections(); server.close();
    await fs.rm(control, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2), option = name => { const index = args.indexOf(`--${name}`); return index >= 0 ? args[index + 1] : undefined; };
  try {
    if (!option('tarball')) throw new Error('tarball_required');
    const report = await acceptFromRegistryFixture({ tarball: option('tarball'), workdir: option('workdir'), keep: option('keep') === '1', npmCli: option('npm-cli') });
    if (option('report')) await fs.writeFile(option('report'), `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
    process.stdout.write(`${JSON.stringify(option('report') ? { ok: report.ok, failed: report.checks.filter(check => !check.ok).map(check => check.id) } : report)}\n`);
    process.exitCode = report.ok ? 0 : 1;
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ ok: false, error: error?.code ?? 'registry_fixture_failed' })}\n`);
    process.exitCode = 1;
  }
}
