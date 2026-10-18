#!/usr/bin/env node
// Binds the packed tarball to release/publication.json, the checked-out source
// and, in release mode, the exact GitHub Actions context. Pending owner
// decisions keep the package private and can never pass release mode.
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectTarball, publicInventory, sensitiveFindings, TarballError } from './tarball.mjs';

export const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const hex = (value, length) => typeof value === 'string' && new RegExp(`^[a-f0-9]{${length}}$`, 'u').test(value);
const exact = /^\d+\.\d+\.\d+$/u;
const licenses = new Set(['Apache-2.0', 'MIT', 'SEE LICENSE IN LICENSE']);
const statuses = { license: ['pending', 'decided'], repository: ['pending', 'decided'], npm_owner: ['pending', 'decided'], mcp_registry: ['pending', 'decided', 'declined'] };
const values = { license: ['spdx', 'license_sha256'], repository: ['url'], npm_owner: ['account'], mcp_registry: ['mcp_name'] };
const repositoryUrl = /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/u;
const mcpName = /^(?:io\.github\.([A-Za-z0-9][A-Za-z0-9-]{0,38})|[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+)\/[A-Za-z0-9._-]{1,100}$/u;
const lifecycle = ['preinstall', 'install', 'postinstall', 'prepare', 'prepublish', 'prepublishOnly', 'prepack', 'postpack', 'publish', 'postpublish'];
const compareVersions = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };

export const loadPublication = (root = packageRoot) => readJson(path.join(root, 'release/publication.json'));

/** Returns pending decision names and invalid recorded decisions. */
export function decisionState(publication) {
  const pending = [], problems = [], decisions = publication.decisions ?? {};
  for (const [name, allowed] of Object.entries(statuses)) {
    const decision = decisions[name];
    if (!decision || !allowed.includes(decision.status)) { problems.push(`decision_${name}_status_invalid`); continue; }
    if (decision.status === 'pending') {
      pending.push(name);
      if ([...values[name], 'reference'].some(key => decision[key] !== null)) problems.push(`decision_${name}_pending_has_value`);
      continue;
    }
    if (typeof decision.reference !== 'string' || decision.reference.trim().length < 8 || decision.reference.length > 500) problems.push(`decision_${name}_reference_required`);
  }
  const { license, repository, npm_owner: owner, mcp_registry: registry } = decisions;
  if (license?.status === 'decided' && (!licenses.has(license.spdx) || !hex(license.license_sha256, 64))) problems.push('decision_license_invalid');
  const repo = repository?.status === 'decided' ? repositoryUrl.exec(repository.url ?? '') : null;
  if (repository?.status === 'decided' && (!repo || repo[2].endsWith('.git'))) problems.push('decision_repository_invalid');
  if (owner?.status === 'decided') {
    const scope = /^@([^/]+)\//u.exec(publication.package?.name ?? '')?.[1];
    if (!/^[a-z0-9][a-z0-9._-]{0,213}$/u.test(owner.account ?? '') || (scope && scope !== owner.account)) problems.push('decision_npm_owner_invalid');
  }
  if (registry?.status === 'decided') {
    const match = mcpName.exec(registry.mcp_name ?? '');
    if (!match || (match[1] && repo && match[1].toLowerCase() !== repo[1].toLowerCase())) problems.push('decision_mcp_registry_invalid');
  }
  if (registry?.status === 'declined' && registry.mcp_name !== null) problems.push('decision_mcp_registry_invalid');
  return { pending, problems, repository: repo ? { owner: repo[1], name: repo[2], url: repository.url } : null };
}

/** Once every decision is recorded, the package metadata and LICENSE must match it.
 * Needs no CI context, so it also guards the local first-version path. */
export function decidedMetadataProblems(publication, manifest, licenseBytes) {
  const problems = [], state = decisionState(publication);
  // Invalid records must fail every caller, including the final staged-package
  // check, which does not run sourceProblems first.
  problems.push(...state.problems);
  if (manifest.private !== undefined) problems.push('private_flag_present');
  for (const pending of state.pending) problems.push(`decision_pending:${pending}`);
  if (state.pending.length || state.problems.length) return problems;
  const { license, repository, mcp_registry: registry } = publication.decisions;
  if (manifest.license !== license.spdx) problems.push('decided_license_mismatch');
  if (!licenseBytes || sha256(licenseBytes) !== license.license_sha256) problems.push('decided_license_file_mismatch');
  if (manifest.repository?.type !== 'git' || manifest.repository?.url !== `git+${repository.url}.git`) problems.push('decided_repository_mismatch');
  if (manifest.homepage !== `${repository.url}#readme`) problems.push('decided_homepage_mismatch');
  if (registry.status === 'decided' ? manifest.mcpName !== registry.mcp_name : manifest.mcpName !== undefined) problems.push('decided_mcp_name_mismatch');
  return problems;
}

/** Source tree checks shared by candidate and release mode. */
export async function sourceProblems(root, publication, { release = false } = {}) {
  const problems = [], manifest = await readJson(path.join(root, 'package.json'));
  const lock = await readJson(path.join(root, 'package-lock.json')), state = decisionState(publication);
  const { name, version, files } = publication.package ?? {};
  if (publication.schema !== 'wolf-agents-mcp-publication-1') problems.push('publication_schema_invalid');
  if (manifest.name !== name || manifest.version !== version) problems.push('package_identity_mismatch');
  if (!exact.test(version ?? '') || !Array.isArray(files) || !files.includes('package.json')) problems.push('publication_package_invalid');
  const rootLock = lock.packages?.[''] ?? {};
  if (lock.name !== manifest.name || lock.version !== manifest.version || lock.lockfileVersion !== 3) problems.push('lockfile_identity_mismatch');
  for (const key of ['name', 'version', 'license', 'dependencies', 'devDependencies', 'bin', 'engines'])
    if (!isDeepStrictEqual(rootLock[key], manifest[key])) problems.push(`lockfile_root_${key}_mismatch`);
  for (const [dependency, range] of Object.entries({ ...manifest.dependencies, ...manifest.devDependencies }))
    if (!exact.test(range)) problems.push(`dependency_not_exact:${dependency}`);
  for (const [location, entry] of Object.entries(lock.packages ?? {})) {
    if (!location) continue;
    if (!entry.resolved?.startsWith(`${publication.package.registry}`) || !/^sha512-[A-Za-z0-9+/]{86}==$/u.test(entry.integrity ?? '')) problems.push(`lockfile_entry_unbound:${location}`);
    if (entry.hasInstallScript) problems.push(`lockfile_install_script:${location}`);
  }
  for (const script of lifecycle) if (manifest.scripts?.[script] !== undefined) problems.push(`lifecycle_script_present:${script}`);
  if (manifest.publishConfig?.registry !== publication.package.registry || manifest.publishConfig?.access !== 'public') problems.push('publish_config_mismatch');
  // Check executable registry recipes, not incidental version mentions in
  // prose. A README can describe the new version while still installing an old one.
  const packageReference = new RegExp(`${name.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&')}(?=@|\\s|$)(?:@([^\\s;]+))?`, 'gu');
  for (const document of ['README.md', 'README.de.md', 'examples/CI.md']) {
    const text = await readFile(path.join(root, document), 'utf8');
    const code = [...text.matchAll(/^(`{3,}|~{3,})[^\n]*\n([\s\S]*?)^\1\s*$/gmu)].map(match => match[2]).join('\n');
    const references = code.split('\n').filter(line => /\bnpm\s+(?:install|i)\b/u.test(line))
      .flatMap(line => [...line.matchAll(packageReference)]);
    if (!references.length) problems.push(`install_reference_missing:${document}`);
    if (references.some(match => match[1] !== version)) problems.push(`install_reference_version_mismatch:${document}`);
  }
  problems.push(...await documentationProblems(root, publication));
  const skill = await readFile(path.join(root, 'skills/wolf-agents/SKILL.md'), 'utf8');
  if (!skill.includes(`version: "${version}"`)) problems.push('skill_version_mismatch');
  problems.push(...state.problems);
  if (state.pending.length) {
    if (manifest.private !== true) problems.push('pending_decisions_require_private_package');
    if (manifest.license !== 'UNLICENSED' || manifest.repository !== undefined || manifest.mcpName !== undefined) problems.push('pending_decisions_metadata_present');
  }
  if (release || !state.pending.length)
    problems.push(...decidedMetadataProblems(publication, manifest, await readFile(path.join(root, 'LICENSE')).catch(() => undefined)));
  return problems;
}

/** Public relative links must also work in the installed package. Source-only
 * release instructions are checked in the source tree, never silently shipped. */
export async function documentationProblems(root, publication) {
  const problems = [], packed = new Set(publication.package.files);
  const documents = [...packed].filter(file => file.endsWith('.md'));
  for (const document of [...documents, 'RELEASING.md']) {
    const text = await readFile(path.join(root, document), 'utf8');
    const prose = text.replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\s*$/gmu, '');
    const links = [...prose.matchAll(/\[[^\]]*\]\((<[^>]+>|[^()\s]+)(?:\s+"[^"]*")?\)/gu)]
      .map(match => match[1].replace(/^<|>$/gu, ''));
    for (const href of links) {
      if (/^(?:[a-z][a-z0-9+.-]*:|#)/iu.test(href)) continue;
      let relative;
      try { relative = decodeURIComponent(href.split(/[?#]/u)[0]); }
      catch { problems.push(`documentation_link_invalid:${document}`); continue; }
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(document), relative));
      if (path.posix.isAbsolute(relative) || target.startsWith('../')
          || !(await readFile(path.join(root, target)).catch(() => null)))
        problems.push(`documentation_link_missing:${document}:${target}`);
      else if (packed.has(document) && !packed.has(target))
        problems.push(`documentation_link_not_packaged:${document}:${target}`);
    }
    const languageTargets = document === 'README.md' ? ['README.de.md']
      : document === 'README.de.md' ? ['README.md'] : document === 'README.en.md' ? ['README.md', 'README.de.md'] : [];
    for (const target of languageTargets)
      if (!links.some(href => href.replace(/^\.\//u, '').split('#')[0] === target))
        problems.push(`documentation_language_link_missing:${document}:${target}`);
  }
  return problems;
}

/** The packed archive must contain exactly the approved files, byte-identical to the source tree. */
export async function tarballProblems(root, publication, report) {
  const problems = [], expected = new Set(publication.package.files), actual = new Set(report.entries.map(entry => entry.path));
  for (const file of expected) if (!actual.has(file)) problems.push(`tarball_missing:${file}`);
  for (const entry of report.entries) {
    if (!expected.has(entry.path)) { problems.push(`tarball_unexpected:${entry.path}`); continue; }
    const source = await readFile(path.join(root, entry.path)).catch(() => undefined);
    if (!source || sha256(source) !== entry.sha256) problems.push(`tarball_source_mismatch:${entry.path}`);
  }
  const packed = report.entries.find(entry => entry.path === 'package.json');
  if (packed) {
    const manifest = JSON.parse(packed.data.toString('utf8'));
    for (const target of [...Object.values(manifest.bin ?? {}), ...Object.values(manifest.exports ?? {})]) {
      const file = target.replace(/^\.\//u, '');
      if (!actual.has(file)) problems.push(`tarball_target_missing:${file}`);
      else if (Object.values(manifest.bin ?? {}).includes(target) && report.entries.find(entry => entry.path === file).mode !== '755') problems.push(`tarball_bin_not_executable:${file}`);
    }
  }
  for (const finding of sensitiveFindings(report.entries)) problems.push(`tarball_sensitive:${finding.rule}:${finding.path}`);
  return problems;
}

/** Exact GitHub Actions identity of an approved release run. */
export function contextProblems(env, publication, report, expected) {
  const problems = [], state = decisionState(publication), { name, version } = publication.package;
  const { tag_prefix: prefix, workflow, minimum_npm: minimumNpm, maximum_npm_exclusive: maximumNpm } = publication.release;
  const tagRef = `refs/tags/${prefix}${version}`;
  if (expected.name !== name) problems.push('expected_name_mismatch');
  if (expected.version !== version) problems.push('expected_version_mismatch');
  if (!hex(expected.commit, 40)) problems.push('expected_commit_invalid');
  if (!hex(expected.tarSha256, 64) || expected.tarSha256 !== report.tar.sha256) problems.push('expected_tar_sha256_mismatch');
  if (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_EVENT_NAME !== 'workflow_dispatch') problems.push('context_not_manual_actions_run');
  const repository = state.repository ? `${state.repository.owner}/${state.repository.name}` : null;
  if (!repository || (env.GITHUB_REPOSITORY ?? '').toLowerCase() !== repository.toLowerCase()) problems.push('context_repository_mismatch');
  if (env.GITHUB_REF !== tagRef) problems.push('context_ref_not_release_tag');
  if (!hex(expected.commit, 40) || env.GITHUB_SHA !== expected.commit) problems.push('context_commit_mismatch');
  if (!repository || (env.GITHUB_WORKFLOW_REF ?? '').toLowerCase() !== `${repository}/${workflow}@${tagRef}`.toLowerCase()) problems.push('context_workflow_mismatch');
  // Keep release packing on the explicitly qualified npm 11 toolchain.
  if (!exact.test(expected.npmVersion ?? '') || compareVersions(expected.npmVersion, minimumNpm) < 0
      || compareVersions(expected.npmVersion, maximumNpm) >= 0) problems.push('npm_version_unsupported');
  return problems;
}

/** A staged or registry tarball must carry exactly the approved content. */
export function publishedProblems(publication, report, { integrity, tarSha256, name, version }) {
  const problems = [], packed = report.entries.find(entry => entry.path === 'package.json');
  if (publication.schema !== 'wolf-agents-mcp-publication-1') problems.push('publication_schema_invalid');
  const manifest = packed ? JSON.parse(packed.data.toString('utf8')) : {};
  if (manifest.name !== publication.package.name || manifest.version !== publication.package.version) problems.push('published_identity_mismatch');
  if ((name !== undefined && name !== manifest.name) || (version !== undefined && version !== manifest.version)) problems.push('published_expected_identity_mismatch');
  problems.push(...decidedMetadataProblems(publication, manifest, report.entries.find(entry => entry.path === 'LICENSE')?.data));
  if (integrity !== undefined && integrity !== report.tgz.integrity) problems.push('published_integrity_mismatch');
  if (!hex(tarSha256, 64) || tarSha256 !== report.tar.sha256) problems.push('published_content_mismatch');
  const expected = [...publication.package.files].sort(), actual = report.entries.map(entry => entry.path);
  if (!isDeepStrictEqual(actual, expected)) problems.push('published_file_list_mismatch');
  for (const finding of sensitiveFindings(report.entries)) problems.push(`published_sensitive:${finding.rule}:${finding.path}`);
  return problems;
}

/** Writes recorded owner decisions into package.json, development lockfile and LICENSE. */
export async function applyDecisions(root, publication, licenseBytes) {
  const state = decisionState(publication);
  if (state.pending.length || state.problems.length) throw new Error(`decisions_incomplete:${[...state.pending, ...state.problems].join(',')}`);
  const { license, repository, mcp_registry: registry } = publication.decisions;
  if (!Buffer.isBuffer(licenseBytes) || sha256(licenseBytes) !== license.license_sha256) throw new Error('license_file_hash_mismatch');
  const manifestFile = path.join(root, 'package.json'), lockFile = path.join(root, 'package-lock.json');
  const { private: _private, mcpName: _mcpName, repository: _repository, homepage: _homepage, ...manifest } = await readJson(manifestFile);
  const ordered = {};
  for (const [key, value] of Object.entries(manifest)) {
    ordered[key] = key === 'license' ? license.spdx : value;
    if (key === 'description' && registry.status === 'decided') ordered.mcpName = registry.mcp_name;
    if (key === 'license') Object.assign(ordered, { repository: { type: 'git', url: `git+${repository.url}.git` }, homepage: `${repository.url}#readme` });
  }
  const lock = await readJson(lockFile);
  lock.packages[''].license = license.spdx;
  await writeFile(manifestFile, `${JSON.stringify(ordered, null, 2)}\n`);
  await writeFile(lockFile, `${JSON.stringify(lock, null, 2)}\n`);
  await writeFile(path.join(root, 'LICENSE'), licenseBytes);
  return ordered;
}

function options(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 2) {
    if (!/^--[a-z0-9-]+$/u.test(argv[index]) || argv[index + 1] === undefined) throw new Error('usage');
    result[argv[index].slice(2)] = argv[index + 1];
  }
  return result;
}

async function main([mode, ...argv]) {
  const args = options(argv), publication = await loadPublication();
  if (mode === 'apply') {
    const manifest = await applyDecisions(packageRoot, publication, await readFile(args['license-file']));
    return { mode, ok: true, package: `${manifest.name}@${manifest.version}`, license: manifest.license };
  }
  if (mode === 'published') {
    const report = inspectTarball(await readFile(args.tarball));
    const problems = publishedProblems(publication, report, { integrity: args.integrity, tarSha256: args['expect-tar-sha256'],
      name: args['expect-name'], version: args['expect-version'] });
    return { mode, ok: problems.length === 0, package: `${publication.package.name}@${publication.package.version}`, problems, inventory: publicInventory(report) };
  }
  if (mode !== 'candidate' && mode !== 'release') throw new Error('usage');
  const report = inspectTarball(await readFile(args.tarball));
  const problems = [...await sourceProblems(packageRoot, publication, { release: mode === 'release' }), ...await tarballProblems(packageRoot, publication, report)];
  if (mode === 'release') {
    const npmVersion = args['npm-version'] ?? execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim();
    problems.push(...contextProblems(process.env, publication, report, { name: args['expect-name'], version: args['expect-version'],
      commit: args['expect-commit'], tarSha256: args['expect-tar-sha256'], npmVersion }));
  }
  return { mode, ok: problems.length === 0, package: `${publication.package.name}@${publication.package.version}`,
    pending_decisions: decisionState(publication).pending, problems, inventory: publicInventory(report) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const result = await main(process.argv.slice(2));
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exitCode = result.ok ? 0 : 1;
  } catch (error) {
    // Codes only: file system messages would echo local paths.
    const code = error instanceof TarballError ? error.code : error?.message === 'usage' ? 'usage'
      : typeof error?.code === 'string' ? `io_${error.code.toLowerCase()}` : /^[a-z_]+(?::[a-z_,:]*)?$/u.test(error?.message ?? '') ? error.message : 'release_check_failed';
    process.stdout.write(`${JSON.stringify({ ok: false, error: code })}\n`);
    process.exitCode = code === 'usage' ? 64 : 1;
  }
}
