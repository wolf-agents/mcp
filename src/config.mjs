import { WolfError } from './errors.mjs';

export function configuration(env = process.env) {
  let origin;
  try { origin = new URL(env.WOLF_AGENTS_API_ORIGIN); } catch { throw new WolfError('configuration_origin_required'); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash
      || (origin.protocol !== 'https:' && !(env.WOLF_AGENTS_LAB_MODE === '1' && loopback && origin.protocol === 'http:'))
      || (loopback && env.WOLF_AGENTS_LAB_MODE !== '1')) throw new WolfError('configuration_origin_invalid');
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw new WolfError('configuration_tls_verification_required');
  const token = env.WOLF_AGENTS_API_KEY;
  if (typeof token !== 'string' || token.length < 8 || token.length > 512 || /[^\x21-\x7e]/u.test(token))
    throw new WolfError('configuration_key_required');
  return Object.freeze({ origin: origin.origin, token, downloadDirectory: env.WOLF_AGENTS_DOWNLOAD_DIR });
}
