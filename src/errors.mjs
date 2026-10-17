export class WolfError extends Error {
  constructor(code, { status, retryAfter, temporary = false, uncertain = false } = {}) {
    super(code);
    this.name = 'WolfError';
    Object.assign(this, { code, status, retryAfter, temporary, uncertain });
  }
}

// Never serialize an Error, fetch URL, response text, stack or environment.
export function publicError(error) {
  if (!(error instanceof WolfError)) return { code: 'client_failure', temporary: false, uncertain: false };
  return Object.fromEntries(Object.entries({ code: error.code, status: error.status,
    retry_after_seconds: error.retryAfter, temporary: error.temporary, uncertain: error.uncertain })
    .filter(([, value]) => value !== undefined));
}

export function redact(value, secret) {
  if (typeof value === 'string') return secret ? value.split(secret).join('[REDACTED]') : value;
  if (Array.isArray(value)) return value.map(item => redact(item, secret));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .map(([key, item]) => [redact(key, secret), redact(item, secret)]));
  return value;
}
