export class WolfError extends Error {
  constructor(code, { status, retryAfter, temporary = false, uncertain = false } = {}) {
    super(code);
    this.name = 'WolfError';
    Object.assign(this, { code, status, retryAfter, temporary, uncertain });
  }
}

// Only known pre-reservation responses to POST /api/jobs. An arbitrary 503
// (including a database interruption) can still have an uncertain outcome.
const scanLimits = new Set(['scan_capacity', 'host_busy', 'target_cooldown', 'concurrency_limit',
  'account_measurement_budget', 'measurement_budget', 'free_checks_busy', 'start_rate_limit', 'rate_limited',
  'free_daily_limit_reached', 'free_checks_paused_today', 'free_attempt_limit_reached']);
export function scanStartRefusal({ status, code }) {
  return (status === 429 && scanLimits.has(code))
    || (status === 503 && (code === 'measurement_unavailable' || code === 'target_policy_unavailable'));
}

// Never infer a closed account from a rejected credential. Either can produce
// the same 401. Only describe what the portal has confirmed for this request.
const scanProblems = {
  unauthenticated: ['Zugang nicht bestätigt. Konto und API-Schlüssel prüfen.', 'Access was denied. Check the account and API key.'],
  account_inactive: ['Das Konto ist inaktiv.', 'The account is inactive.'],
  account_unavailable: ['Das Konto ist nicht verfügbar.', 'The account is unavailable.'],
  scope_missing: ['Die Berechtigung scan fehlt.', 'The scan permission is missing.'],
  target_excluded: ['Das Ziel ist gesperrt.', 'The target is blocked.'],
  scan_quota_exhausted: ['Das Kontingent ist ausgeschöpft.', 'The scan quota is exhausted.'],
  free_daily_limit_reached: ['Das kostenlose Tageskontingent ist ausgeschöpft.', 'The daily free allowance is exhausted.'],
  free_attempt_limit_reached: ['Die Zahl kostenloser Versuche ist erreicht.', 'The free attempt limit was reached.'],
  free_checks_paused_today: ['Kostenlose Checks pausieren heute.', 'Free checks are paused for today.'],
  free_checks_busy: ['Derzeit ist kein Platz für einen kostenlosen Check frei.', 'No place is available for a free check right now.'],
  concurrency_limit: ['Für dieses Konto sind bereits Checks offen.', 'The account already has open checks.'],
  scan_capacity: ['Kein Platz verfügbar.', 'No place is available.'],
  idempotency_conflict: ['Die gespeicherte Anfrage weicht ab. Original prüfen.', 'This request differs from the saved one. Check the original.'],
};

export function scanProblem(code, locale) {
  return Object.hasOwn(scanProblems, code) ? scanProblems[code][locale === 'de' ? 0 : 1] : '';
}

export function admissionDetail(error, locale) {
  const reason = scanProblem(error.code, locale);
  // A later refusal cannot settle an earlier POST whose reply was lost.
  if (error.uncertain || !scanStartRefusal(error)) return reason;
  return [reason, locale === 'de' ? 'Diese Anfrage zählt nicht zum Verbrauch und nicht als kostenloser Versuch.' : 'This request does not count towards your quota and does not count as a free attempt.'].filter(Boolean).join(' ');
}

// Never serialize an Error, fetch URL, response text, stack or environment.
export function publicError(error) {
  if (!(error instanceof WolfError) || typeof error.code !== 'string' || !/^[a-z][a-z0-9_]{1,63}$/u.test(error.code))
    return { code: 'client_failure', temporary: false, uncertain: false };
  return Object.fromEntries(Object.entries({ code: error.code, status: error.status,
    retry_after_seconds: error.retryAfter, temporary: error.temporary, uncertain: error.uncertain })
    .filter(([, value]) => value !== undefined));
}

// A scan can mention other, unrelated addresses in a redirect, a finding
// or an explanation. Work on whole words before shortening them: otherwise
// the @ ending long credentials may already have disappeared. Semicolons,
// commas and further question marks are all legal inside a query.
export function publicText(value) {
  if (!/[?#@]/u.test(value)) return value;
  return value.replace(/[^\s"<>]+/gu, word => {
    const tail = word.search(/[?#]/u);
    // SPF's neutral qualifier and C# in a programming example are not URLs.
    if (tail !== -1 && !/^(?:\?all[.;,]?|C#(?:-\p{L}+)?)$/iu.test(word)
        && (tail < word.length - 1 || /[./@]/u.test(word))) word = word.slice(0, tail);
    if (!word.includes('@')) return word;
    // Handle every authority, including scheme-relative redirects. A double
    // slash in the middle of a path does not introduce another authority.
    word = word.replace(/(^|[:=(,;'\[])(\/\/)[^/]*@/gu, '$1$2');
    // A redirect may also be quoted without a scheme. Look only up to the
    // first slash. One backwards search even if the password contains @.
    const end = word.indexOf('/');
    const at = word.lastIndexOf('@', end === -1 ? word.length : end);
    return at <= 0 || /(?:^|=)(?:mailto:[^@]*|\*{3})@$/iu.test(word.slice(0, at + 1)) ? word : word.slice(at + 1);
  });
}

function mapText(value, transform) {
  if (typeof value === 'string') return transform(value);
  if (Array.isArray(value)) return value.map(item => mapText(item, transform));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .map(([key, item]) => [transform(key), mapText(item, transform)]));
  return value;
}

export const publicRecord = value => mapText(value, publicText);
export const redact = (value, secret) => mapText(value, text => secret ? text.split(secret).join('[REDACTED]') : text);
