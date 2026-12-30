#!/usr/bin/env node
// Reads an npm package tarball in memory. Nothing is extracted to disk, so a
// hostile archive cannot place symlinks or escape a directory while it is
// inspected. Only regular files below package/ are accepted.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

export class TarballError extends Error {
  constructor(code, detail) { super(detail ? `${code}: ${detail}` : code); this.name = 'TarballError'; this.code = code; this.detail = detail; }
}

const digest = (algorithm, bytes, encoding = 'hex') => createHash(algorithm).update(bytes).digest(encoding);
const field = (block, start, length) => {
  const value = block.subarray(start, start + length), end = value.indexOf(0);
  return value.subarray(0, end < 0 ? value.length : end).toString('utf8');
};
function octal(block, start, length, name) {
  const text = field(block, start, length).trim();
  if (!/^[0-7]{1,12}$/u.test(text)) throw new TarballError('tar_header_invalid', name);
  return Number.parseInt(text, 8);
}
function paxRecords(bytes) {
  const records = {}; let offset = 0;
  while (offset < bytes.length) {
    const space = bytes.indexOf(0x20, offset);
    const length = Number(bytes.subarray(offset, space).toString('ascii'));
    if (space < 0 || !Number.isSafeInteger(length) || length < 5 || offset + length > bytes.length) throw new TarballError('tar_pax_invalid');
    const record = bytes.subarray(space + 1, offset + length - 1).toString('utf8'), equals = record.indexOf('=');
    if (equals < 1 || bytes[offset + length - 1] !== 0x0a) throw new TarballError('tar_pax_invalid');
    records[record.slice(0, equals)] = record.slice(equals + 1);
    offset += length;
  }
  return records;
}
export function safePackagePath(name) {
  if (typeof name !== 'string' || !name.startsWith('package/') || name.length > 512 || /[\\\0\r\n]/u.test(name)) return false;
  const parts = name.split('/');
  return parts.length >= 2 && parts.every(part => part && part !== '.' && part !== '..');
}

/** Returns the exact archive digests and one entry per regular file. */
export function inspectTarball(gzipBytes, { maxCompressed = 8 * 1024 * 1024, maxUncompressed = 64 * 1024 * 1024, maxEntries = 512 } = {}) {
  if (!Buffer.isBuffer(gzipBytes) || gzipBytes.length < 18 || gzipBytes[0] !== 0x1f || gzipBytes[1] !== 0x8b) throw new TarballError('gzip_invalid');
  if (gzipBytes.length > maxCompressed) throw new TarballError('tarball_size_limit');
  let tar;
  try { tar = gunzipSync(gzipBytes, { maxOutputLength: maxUncompressed }); } catch { throw new TarballError('gzip_invalid'); }
  if (tar.length % 512 !== 0) throw new TarballError('tar_length_invalid');
  const entries = [], seen = new Set(), folded = new Set(); let offset = 0, pax = {}, ended = false;
  while (offset + 512 <= tar.length) {
    const block = tar.subarray(offset, offset + 512);
    if (block.every(byte => byte === 0)) { ended = true; break; }
    const stored = octal(block, 148, 8, 'checksum');
    let sum = 0; for (let index = 0; index < 512; index++) sum += index >= 148 && index < 156 ? 0x20 : block[index];
    if (sum !== stored) throw new TarballError('tar_checksum_invalid');
    if (!field(block, 257, 6).startsWith('ustar')) throw new TarballError('tar_format_unsupported');
    const type = String.fromCharCode(block[156] || 0x30), size = octal(block, 124, 12, 'size');
    const dataStart = offset + 512, dataEnd = dataStart + size;
    if (dataEnd > tar.length) throw new TarballError('tar_truncated');
    const data = tar.subarray(dataStart, dataEnd);
    offset = dataStart + Math.ceil(size / 512) * 512;
    if (type === 'x') { pax = paxRecords(data); continue; }
    if (type !== '0') throw new TarballError('tar_entry_type_rejected', type);
    const prefix = field(block, 345, 155), name = pax.path ?? (prefix ? `${prefix}/${field(block, 0, 100)}` : field(block, 0, 100));
    const linkname = pax.linkpath ?? field(block, 157, 100);
    pax = {};
    if (!safePackagePath(name)) throw new TarballError('tar_path_rejected', name);
    if (linkname) throw new TarballError('tar_link_rejected', name);
    if (seen.has(name) || folded.has(name.toLowerCase())) throw new TarballError('tar_duplicate_path', name);
    seen.add(name); folded.add(name.toLowerCase());
    const mode = octal(block, 100, 8, 'mode') & 0o7777;
    if (mode !== 0o644 && mode !== 0o755) throw new TarballError('tar_mode_rejected', `${name} ${mode.toString(8)}`);
    if (entries.length >= maxEntries) throw new TarballError('tar_entry_limit');
    entries.push({ path: name.slice('package/'.length), mode: mode.toString(8), bytes: size, sha256: digest('sha256', data), data });
  }
  if (!ended || !tar.subarray(offset).every(byte => byte === 0)) throw new TarballError('tar_trailer_invalid');
  if (Object.keys(pax).length) throw new TarballError('tar_pax_invalid');
  return {
    tgz: { bytes: gzipBytes.length, sha256: digest('sha256', gzipBytes), integrity: `sha512-${digest('sha512', gzipBytes, 'base64')}` },
    tar: { bytes: tar.length, sha256: digest('sha256', tar) },
    entries: entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
  };
}

// Generic content markers that must never ship. The exact file allowlist in
// release/publication.json remains the primary control; this is a second net.
const sensitive = [
  ['private_key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/u],
  ['npm_token', /\bnpm_[A-Za-z0-9]{36}\b/u],
  ['github_token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/u],
  ['aws_key', /\bAKIA[0-9A-Z]{16}\b/u],
  ['stripe_live_key', /\b(?:sk|rk)_live_[A-Za-z0-9]{10,}\b/u],
  ['local_user_path', /(?:\/Users\/|\/home\/)[A-Za-z0-9._-]+\/|\b[A-Za-z]:\\Users\\/u],
  ['local_temp_path', /\/private\/(?:tmp|var)\/|\/var\/folders\//u],
  ['private_network_address', /\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/u],
];
const sensitiveNames = /(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|\.git(?:\/|$)|id_[a-z0-9]+|[^/]*\.(?:pem|key|p12|pfx|tgz|log))$|(?:^|\/)(?:node_modules|test|\.test-artifacts)\//iu;
const allowedEmails = new Set(['security@wolf-agents.com', 'info@wolf-agents.com']);
// RFC 2606/6761 reserved names are synthetic by definition.
const reservedDomain = /(?:\.(?:test|example|invalid|localhost)|(?:^|\.)example\.(?:com|net|org))$/iu;
// Public links are deliberate: a new host must be added here consciously.
const allowedHosts = new Set(['wolf-agents.com', 'app.wolf-agents.com', 'registry.npmjs.org', 'docs.npmjs.com', 'nodejs.org', 'github.com', 'docs.github.com', 'docs.gitlab.com',
  'agentskills.io', 'docs.mistral.ai', 'modelcontextprotocol.io', 'ts.sdk.modelcontextprotocol.io', 'www.apache.org', 'opensource.org', 'localhost', '127.0.0.1', '[::1]']);
const hostOf = authority => {
  const host = authority.slice(authority.lastIndexOf('@') + 1);
  return (host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(/[:/?#]/u)[0]).replace(/\.$/u, '').toLowerCase();
};

/** extraPatterns: [rule, RegExp] pairs for private, non-exported marker lists. */
export function sensitiveFindings(entries, { extraPatterns = [], checkNames = true } = {}) {
  const findings = [];
  for (const entry of entries) {
    if (checkNames && sensitiveNames.test(entry.path)) findings.push({ path: entry.path, rule: 'file_name' });
    const text = entry.data.toString('utf8');
    for (const [rule, pattern] of [...sensitive, ...extraPatterns]) if (pattern.test(text)) findings.push({ path: entry.path, rule });
    for (const [, authority] of text.matchAll(/\bhttps?:\/\/([^\s/"'`)<>\]]+\]?)/gu)) {
      // "… starting with http://." ends a sentence and names no host.
      if (authority === '.') continue;
      const host = hostOf(authority);
      if (!allowedHosts.has(host) && !reservedDomain.test(host)) findings.push({ path: entry.path, rule: 'url_host', value: host });
    }
    for (const email of text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/gu) ?? [])
      if (!allowedEmails.has(email.toLowerCase()) && !reservedDomain.test(email.split('@')[1])) findings.push({ path: entry.path, rule: 'email_address', value: email });
  }
  return findings;
}

export const publicInventory = report => ({ tgz: report.tgz, tar: report.tar,
  files: report.entries.map(({ path, mode, bytes, sha256 }) => ({ path, mode, bytes, sha256 })) });

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const report = inspectTarball(await readFile(process.argv[2]));
    process.stdout.write(`${JSON.stringify({ ...publicInventory(report), sensitive_findings: sensitiveFindings(report.entries) }, null, 2)}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ error: error instanceof TarballError ? error.code : 'tarball_unreadable' })}\n`);
    process.exitCode = 1;
  }
}
