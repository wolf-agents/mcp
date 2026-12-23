import { WolfError } from './errors.mjs';

// Identity normalization only. The platform remains the authority for DNS,
// SSRF, admitted targets and measurement boundaries.
const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u;

// The e-mail check takes a domain, an e-mail address or a whole web address, like the
// form on the website. The part before the @ is personal data and never leaves this process.
function emailDomain(value) {
  const entry = (/<([^<>]*)>$/u.exec(value)?.[1] ?? value).trim().replace(/^(?:mailto:|[a-z][a-z0-9+.-]*:\/\/)/iu, '');
  for (const candidate of [entry.split(/[/?#]/u, 1)[0], entry]) {
    const parts = candidate.split('@');
    let domain = parts.at(-1).trim().replace(/:\d*$/u, '').replace(/[.,;]+$/u, '').toLowerCase();
    if (parts.length > 2 || !domain || /[\s%:<>"(),;[\]/?#]/u.test(domain)) continue;
    if (/[^\u0000-\u007f]/u.test(domain)) {
      try { domain = new URL('http://' + domain).hostname; } catch { continue; }
    }
    domain = domain.replace(/^www\./u, '');
    if (domainPattern.test(domain)) return domain;
  }
  return null;
}

export function normalizeIdentityTarget(kind, input) {
  if (typeof input !== 'string' || /[\\\u0000-\u001f\u007f]/u.test(input)) throw new WolfError('invalid_target');
  const target = input.trim();
  if (!target || target.length > 2048) throw new WolfError('invalid_target');
  if (kind === 'email') {
    const domain = emailDomain(target);
    if (!domain) throw new WolfError('invalid_target');
    return domain;
  }
  if (/[\s#]/u.test(target)) throw new WolfError('invalid_target');
  let url;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/iu.test(target) ? target : 'https://' + target); }
  catch { throw new WolfError('invalid_target'); }
  if (!['web', 'api'].includes(kind) || !['http:', 'https:'].includes(url.protocol)
      || (kind === 'api' && url.protocol !== 'https:') || url.username || url.password
      || url.port || !domainPattern.test(url.hostname) || url.href.length > 2048)
    throw new WolfError('invalid_target');
  return url.href;
}
