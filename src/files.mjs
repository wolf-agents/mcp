import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { WolfError } from './errors.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const safeName = name => typeof name === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/u.test(name)
  && !name.includes('..');
const same = (a, b) => a.dev === b.dev && a.ino === b.ino;

async function checkedDirectory(root) {
  if (!root || !path.isAbsolute(root) || path.normalize(root) !== root || root === path.parse(root).root)
    throw new WolfError('download_directory_invalid');
  let current = path.parse(root).root;
  for (const part of root.slice(current.length).split(path.sep)) {
    current = path.join(current, part);
    const stat = await fs.lstat(current);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new WolfError('download_directory_symlink');
    // A sticky ancestor such as /tmp cannot be renamed by an unrelated user.
    if ((stat.mode & 0o022) && !(stat.mode & 0o1000)) throw new WolfError('download_directory_writable');
  }
  const rootStat = await fs.lstat(root);
  if (rootStat.uid !== process.getuid?.() || (rootStat.mode & 0o077)) throw new WolfError('download_directory_private_required');
  if ((rootStat.mode & 0o700) !== 0o700) throw new WolfError('download_directory_access_required');
  const handle = await fs.open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  if (!same(rootStat, await handle.stat())) { await handle.close(); throw new WolfError('download_directory_changed'); }
  return { handle, stat: rootStat };
}

/** Flat filenames, private pre-existing directory, O_EXCL/O_NOFOLLOW, hash and
 * length checks, then no-replace link commit. Linux resolves through the held
 * directory FD. Other POSIX systems recheck identity; same-UID hostile renames
 * are outside the local process trust boundary (Node has no portable openat). */
export async function saveOriginal(root, name, source, expected = {}, secret) {
  if (!safeName(name)) throw new WolfError('download_filename_invalid');
  let held, partial, partialStat, file;
  try {
    held = await checkedDirectory(root);
    const directory = process.platform === 'linux' ? `/proc/self/fd/${held.handle.fd}` : root;
    const assertHeld = async () => {
      const current = await fs.lstat(root);
      if (!current.isDirectory() || !same(current, held.stat)) throw new WolfError('download_directory_changed');
    };
    await assertHeld();
    const destination = path.join(directory, name);
    // Reserve this name across processes before fetching the first block.
    // Check the final path *after* obtaining exclusivity: a previous writer
    // may have just linked the destination and removed its partial.
    partial = path.join(directory, `.wolf-${name}.partial`);
    file = await fs.open(partial, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    partialStat = await file.stat();
    const existing = await fs.lstat(destination).catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (existing) throw new WolfError('download_exists');
    if (expected.bytes !== undefined) {
      const { bavail, bsize } = await fs.statfs(directory, { bigint: true });
      if (bavail * bsize < BigInt(expected.bytes)) throw new WolfError('download_space_insufficient');
    }
    const bytes = typeof source === 'function' ? await source() : source;
    if (!Buffer.isBuffer(bytes) || bytes.length > 64 * 1024 * 1024) throw new WolfError('download_size_limit');
    if (secret && bytes.includes(Buffer.from(secret))) throw new WolfError('secret_in_response');
    const digest = sha256(bytes);
    if (expected.bytes !== undefined && expected.bytes !== bytes.length) throw new WolfError('download_size_mismatch');
    if (expected.sha256 !== undefined && expected.sha256 !== digest) throw new WolfError('download_hash_mismatch');
    await file.writeFile(bytes); await file.sync(); await file.close(); file = undefined;
    await assertHeld();
    await fs.link(partial, destination);
    await held.handle.sync();
    return { filename: name, bytes: bytes.length, sha256: digest };
  } catch (error) {
    if (error instanceof WolfError) throw error;
    throw new WolfError(error?.code === 'EEXIST' ? 'download_exists' : 'download_io_failed');
  } finally {
    await file?.close().catch(() => {});
    if (partial && partialStat) {
      const current = await fs.lstat(partial).catch(() => undefined);
      if (current && same(current, partialStat)) await fs.unlink(partial).catch(() => {});
    }
    await held?.handle.close().catch(() => {});
  }
}
