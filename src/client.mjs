import { WolfError, publicError } from './errors.mjs';
import { sha256, saveOriginal, safeName } from './files.mjs';
import { normalizeIdentityTarget } from './target.mjs';

export { configuration } from './config.mjs';
export { WolfError, publicError } from './errors.mjs';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
export function requireId(id) { if (typeof id !== 'string' || !UUID.test(id)) throw new WolfError('invalid_id'); return id; }
export function requireKey(key) {
  if (typeof key !== 'string' || !/^[\x21-\x7e]{8,100}$/u.test(key)) throw new WolfError('idempotency_key_invalid');
  return key;
}
const temporaryStatuses = new Set([408, 429, 500, 502, 503, 504]);
// Server states that reject a request for good although their HTTP status is
// otherwise retried. `report_acceptance_closed`: report redemption is switched
// off on the platform. The server checks this before accepting anything, so
// nothing was created and repeating the request cannot succeed.
const definitiveCodes = new Set(['report_acceptance_closed']);
// These two API operations replay the exact owned object/digest instead of a
// caller key. Keep the exception bounded to their public REST routes.
const objectReplayPath = /^\/api\/(?:report-processing\/offers\/[0-9a-f-]{36}\/accept|reports\/[0-9a-f-]{36}\/processing)$/iu;
// This POST computes a private template without storing or accepting anything.
const templatePath = '/api/report-processing/onward-template';
const validDigest = value => typeof value === 'string' && /^[0-9a-f]{64}$/u.test(value);
const pause = (ms, signal, uncertain = false) => new Promise((resolve, reject) => {
  const cancelled = () => reject(new WolfError('client_cancelled', { temporary: true, uncertain }));
  if (signal?.aborted) { cancelled(); return; }
  const stop = () => { clearTimeout(timer); cancelled(); };
  const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
  signal?.addEventListener('abort', stop, { once: true });
});
function retrySeconds(header) {
  if (!header) return undefined;
  if (/^\d+$/u.test(header)) return Math.min(Number(header), 2_147_483);
  const time = Date.parse(header);
  return Number.isFinite(time) ? Math.max(0, Math.ceil((time - Date.now()) / 1000)) : undefined;
}
async function limitedBody(response, limit) {
  const length = response.headers.get('content-length');
  if (length && (!/^\d+$/u.test(length) || Number(length) > limit)) {
    await response.body?.cancel(); throw new WolfError('response_size_limit');
  }
  const parts = []; let total = 0;
  if (response.body) {
    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        total += value.length;
        if (total > limit) { await reader.cancel(); throw new WolfError('response_size_limit'); }
        parts.push(Buffer.from(value));
      }
    } finally { reader.releaseLock(); }
  }
  return Buffer.concat(parts, total);
}

/** Only public authenticated REST. No scanner or ledger implementation lives here. */
export class WolfClient {
  constructor(config, { fetchImpl = globalThis.fetch, timeoutMs = 15_000, maxRetries = 3, budgetMs = 30_000 } = {}) {
    this.config = config; this.fetch = fetchImpl;
    this.timeoutMs = Math.max(1, Math.min(timeoutMs, 30_000));
    this.maxRetries = Math.max(0, Math.min(maxRetries, 3));
    this.budgetMs = Math.max(1, Math.min(budgetMs, 120_000));
  }
  async request(path, { method = 'GET', body, key, deadline = Date.now() + this.budgetMs,
    signal, binary = false, maxBytes = binary ? 64 * 1024 * 1024 : 8 * 1024 * 1024 } = {}) {
    // Paths come only from methods below; reject origin/path confusion even for callers of this class.
    if (typeof path !== 'string' || !path.startsWith('/api/') || /[\\\r\n#]/u.test(path)
      || new URL(path, this.config.origin).origin !== this.config.origin
      || !new URL(path, this.config.origin).pathname.startsWith('/api/') || new URL(path, this.config.origin).pathname.startsWith('/api/internal/'))
      throw new WolfError('request_path_invalid');
    if (method !== 'GET' && method !== 'POST') throw new WolfError('request_method_invalid');
    if (method === 'POST' && (key !== undefined || (!objectReplayPath.test(path) && path !== templatePath))) requireKey(key);
    // Snapshot once: profile/fact objects may change while a request is in
    // flight, but retrying the same logical mutation must send identical bytes.
    const encodedBody = body === undefined ? undefined : JSON.stringify(body);
    let lastError;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      if (signal?.aborted) throw new WolfError('client_cancelled', { temporary: true, uncertain: method === 'POST' });
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw lastError ?? new WolfError('client_budget_exhausted', { temporary: true, uncertain: method === 'POST' });
      const timeout = AbortSignal.timeout(Math.min(this.timeoutMs, remaining));
      try {
        const response = await this.fetch(new URL(path, this.config.origin), {
          method, redirect: 'manual', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
          headers: { Authorization: `Bearer ${this.config.token}`, Accept: binary ? '*/*' : 'application/json',
            ...(encodedBody !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(key ? { 'Idempotency-Key': key } : {}) },
          ...(encodedBody !== undefined ? { body: encodedBody } : {}),
        });
        if (response.status >= 300 && response.status < 400) {
          await response.body?.cancel(); throw new WolfError('redirect_rejected', { status: response.status, uncertain: method === 'POST' });
        }
        const bytes = await limitedBody(response, response.ok ? maxBytes : 32_768);
        if (bytes.includes(Buffer.from(this.config.token))) throw new WolfError('secret_in_response');
        if (!response.ok) {
          let code = `http_${response.status}`;
          try {
            const value = JSON.parse(bytes.toString('utf8'));
            if (typeof value.code === 'string' && /^[a-z][a-z0-9_]{1,63}$/u.test(value.code)) code = value.code;
          } catch { /* An HTML error must never enter an agent prompt or log. */ }
          if (definitiveCodes.has(code)) throw new WolfError(code, { status: response.status });
          throw new WolfError(code, { status: response.status, retryAfter: retrySeconds(response.headers.get('retry-after')),
            temporary: temporaryStatuses.has(response.status), uncertain: method === 'POST' && response.status >= 500 });
        }
        if (binary) return bytes;
        let value;
        try { value = JSON.parse(bytes.toString('utf8')); } catch { throw new WolfError('response_json_invalid', { uncertain: method === 'POST' }); }
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new WolfError('response_contract_invalid', { uncertain: method === 'POST' });
        return value;
      } catch (error) {
        const previouslyUnclear = lastError?.uncertain;
        const reason = signal?.aborted ? 'client_cancelled' : timeout.aborted ? 'client_timeout' : 'transport_unavailable';
        lastError = error instanceof WolfError ? error : new WolfError(reason, { temporary: true, uncertain: method === 'POST' });
        // A successful/unclear response that cannot be interpreted does not
        // prove rejection. Preserve the original key even for a local parse,
        // size or integrity failure after POST.
        if (method === 'POST' && !definitiveCodes.has(lastError.code)
            && (previouslyUnclear || !lastError.status || lastError.status >= 500 || lastError.status < 400)) lastError.uncertain = true;
        if (!lastError.temporary || attempt === this.maxRetries) throw lastError;
        const delay = lastError.retryAfter === undefined ? Math.min(500 * 2 ** attempt, 4_000) : lastError.retryAfter * 1000;
        if (Date.now() + delay >= deadline) throw lastError;
        await pause(delay, signal, lastError.uncertain);
      }
    }
    throw lastError;
  }
  async startScan({ request_key, kind, target, fresh = true, dkim_selectors }, options) {
    if (!['web', 'email', 'api'].includes(kind) || typeof target !== 'string' || target.length < 1 || target.length > 2048
        || typeof fresh !== 'boolean' || dkim_selectors !== undefined && (kind !== 'email' || !Array.isArray(dkim_selectors)
          || dkim_selectors.some(name => typeof name !== 'string'))) throw new WolfError('invalid_scan_selection');
    // Of an e-mail address only the domain is sent; the platform would remove the rest as well.
    if (kind === 'email') target = normalizeIdentityTarget(kind, target);
    const job = await this.request('/api/jobs', { ...options, method: 'POST', key: request_key, body: { kind, target, fresh, ...(dkim_selectors ? { dkim_selectors } : {}) } });
    if (!UUID.test(job.id ?? '') || !['reserved', 'recovery_held', 'complete', 'released'].includes(job.state))
      throw new WolfError('response_contract_invalid', { uncertain: true });
    return job;
  }
  async getJob(id, options) {
    const job = await this.request(`/api/jobs/${requireId(id)}`, options);
    if (job.id !== id.toLowerCase()) throw new WolfError('response_contract_invalid');
    return job;
  }
  usage(options) { return this.request('/api/usage', options); }
  reportOptions(options) { return this.request('/api/report-options', options); }
  onwardTemplate({facts,locale},options) { return this.request('/api/report-processing/onward-template',{...options,method:'POST',body:{facts,locale}}); }
  preparePresentation({request_key,...body}, options) { return this.request('/api/report-presentations', { ...options, method: 'POST', key:request_key, body }); }
  processingOffer({request_key,...body}, options) { return this.request('/api/report-processing/offers', { ...options, method:'POST',key:request_key,body }); }
  async processingAccept({ offer_id, digest, accept }, options) {
    requireId(offer_id);
    if (accept !== true || !validDigest(digest)) throw new WolfError('invalid_processing_acceptance');
    return this.request(`/api/report-processing/offers/${offer_id}/accept`, { ...options, method: 'POST', key: undefined, body: { digest, accept } });
  }
  async processingRebind({ report_id, processing, accept }, options) {
    requireId(report_id);
    if (accept !== true || !processing || !UUID.test(processing.id ?? '') || !validDigest(processing.digest))
      throw new WolfError('invalid_processing_acceptance');
    return this.request(`/api/reports/${report_id}/processing`, { ...options, method: 'POST', key: undefined,
      body: { processing: { id: processing.id, digest: processing.digest }, accept } });
  }
  async redeemReport({ request_key, job_id, legal_context, edition, confirm_selection, presentation, delivery }, options) {
    requireId(job_id);
    if (confirm_selection !== true || typeof legal_context !== 'string' || !legal_context || legal_context.length > 32
        || typeof edition !== 'string' || !edition || edition.length > 80) throw new WolfError('invalid_report_selection');
    const report = await this.request('/api/reports', { ...options, method: 'POST', key: request_key,
      body: { job_id, legal_context, edition, confirm_selection, ...(presentation===undefined?{}:{presentation}), ...(delivery===undefined?{}:{delivery}) } });
    if (!UUID.test(report.id ?? '') || typeof report.state !== 'string') throw new WolfError('response_contract_invalid', { uncertain: true });
    return report;
  }
  listReports(page = 1, options) {
    if (!Number.isInteger(page) || page < 1 || page > 10_000) throw new WolfError('invalid_page');
    return this.request(`/api/reports?page=${page}`, options);
  }
  async getReport(id, options) {
    const report = await this.request(`/api/reports/${requireId(id)}`, options);
    if (report.id !== id.toLowerCase()) throw new WolfError('response_contract_invalid');
    return report;
  }
  async waitFor(type, initial, { deadline = Date.now() + this.budgetMs, signal } = {}) {
    // A replay or cache hit may already be terminal. The start response
    // contains neither the result nor the reason for a released reservation.
    if (type === 'scan' && ((initial.state === 'complete' && !Object.hasOwn(initial, 'result'))
        || (initial.state === 'released' && !Object.hasOwn(initial, 'error_code'))))
      return { outcome: 'finished', value: await this.getJob(initial.id, { deadline, signal }) };
    let value = initial;
    for (let polls = 0; polls < 60; polls++) {
      const open = type === 'scan' ? ['reserved', 'recovery_held'].includes(value.state) : !['ready', 'failed', 'revoked'].includes(value.state);
      if (!open) return { outcome: 'finished', value };
      if (Date.now() + 2_000 >= deadline) return { outcome: 'open', value };
      try {
        await pause(2_000, signal);
        value = await (type === 'scan' ? this.getJob(value.id, { deadline, signal }) : this.getReport(value.id, { deadline, signal }));
      } catch (error) {
        if (!(error instanceof WolfError) || !error.temporary) throw error;
        return { outcome: 'open', value, error: publicError(error) };
      }
    }
    return { outcome: 'open', value };
  }
  async saveRawJob(id, filename, options) {
    const job = await this.getJob(id, options), result = job.result;
    // A released job can carry an incomplete measurement; it is saved unchanged as well.
    if (!['complete', 'released'].includes(job.state) || !result || typeof result.json !== 'string'
        || !/^[a-f0-9]{64}$/u.test(result.digest ?? '')) throw new WolfError('measurement_unavailable');
    if (result.id !== job.id || result.kind !== job.kind || result.target !== job.target)
      throw new WolfError('response_contract_invalid');
    const bytes = Buffer.from(result.json);
    const file = await saveOriginal(this.config.downloadDirectory, filename, bytes, { sha256: result.digest }, this.config.token);
    return { job_id: id, file, versions: result.versions, measured_at: result.measuredAt, untrusted_data: true };
  }
  async downloadReport({ report_id, filename, variant_id, contract = false, save_as }, options) {
    const report = await this.getReport(report_id, options);
    let metadata, endpoint;
    if (contract) {
      metadata = report.contract; endpoint = `/api/reports/${report_id}/contract`;
    } else {
      if (!safeName(filename)) throw new WolfError('download_filename_invalid');
      const files = variant_id ? report.variants?.find(value => value.id === requireId(variant_id))?.files : report.files;
      metadata = files?.find(value => value.name === filename);
      endpoint = `/api/reports/${report_id}/${variant_id ? `variants/${variant_id}/` : ''}files/${encodeURIComponent(filename)}`;
    }
    if (!metadata || !Number.isSafeInteger(metadata.bytes) || metadata.bytes < 0 || metadata.bytes > 64 * 1024 * 1024
        || !/^[a-f0-9]{64}$/u.test(metadata.sha256 ?? '')) throw new WolfError('original_unavailable');
    // Reconstruct the known REST path. Metadata URLs can never redirect a bearer key.
    const retrieve = () => this.request(endpoint, { ...options, binary: true, maxBytes: metadata.bytes });
    return { report_id, variant_id, contract,
      file: await saveOriginal(this.config.downloadDirectory, save_as ?? metadata.name, retrieve, metadata, this.config.token) };
  }
}

export const requestKey = identity => sha256(JSON.stringify(identity));
