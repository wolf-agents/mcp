import { WolfClient, requestKey, WolfError, publicError } from './client.mjs';
import { summarizeJob, qualityGate } from './summary.mjs';

// Identity normalization only. The platform remains the authority for DNS,
// SSRF, admitted targets and measurement boundaries.
const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u;
export function normalizeIdentityTarget(kind, input) {
  if (typeof input !== 'string' || /[\\\u0000-\u001f\u007f]/u.test(input)) throw new WolfError('invalid_target');
  const target = input.trim();
  if (!target || target.length > 2048 || /[\s#]/u.test(target)) throw new WolfError('invalid_target');
  if (kind === 'email') {
    const domain = target.toLowerCase().replace(/^www\./u, '');
    if (!domainPattern.test(domain)) throw new WolfError('invalid_target');
    return domain;
  }
  let url;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/iu.test(target) ? target : 'https://' + target); }
  catch { throw new WolfError('invalid_target'); }
  if (!['web', 'api'].includes(kind) || !['http:', 'https:'].includes(url.protocol)
      || (kind === 'api' && url.protocol !== 'https:') || url.username || url.password
      || url.port || !domainPattern.test(url.hostname) || url.href.length > 2048)
    throw new WolfError('invalid_target');
  return url.href;
}

export function ciIdentity({ runId, kind, target, fresh = true }) {
  if (typeof runId !== 'string' || !runId || runId.length > 256 || /[\u0000-\u001f\u007f]/u.test(runId)) throw new WolfError('logical_run_id_required');
  const normalizedTarget = normalizeIdentityTarget(kind, target);
  const identity = { contract: 'wolf-ci-run-1', logical_run_id: runId, operation: 'scan', kind, target: normalizedTarget, selection: { fresh } };
  return { ...identity, request_key: requestKey(identity) };
}

/** Exit 0 = complete supported measurement passed threshold; 1 = failed/gate
 * failed; 2 = open/uncertain. Never start another logical job on an unclear result. */
export async function runCi({ client, runId, kind, target, fresh = true, minimumScore = 80, budgetMs = 120_000, signal, onPrepared = () => {} }) {
  if (!Number.isFinite(minimumScore) || minimumScore < 0 || minimumScore > 1000 || !Number.isInteger(budgetMs) || budgetMs < 1 || budgetMs > 120_000)
    throw new WolfError('ci_configuration_invalid');
  const identity = ciIdentity({ runId, kind, target, fresh });
  // Available before the very first mutating request, also reproducible after a restart.
  await onPrepared(identity);
  const deadline = Date.now() + budgetMs;
  let job;
  try {
    job = await client.startScan({ request_key: identity.request_key, kind, target: identity.target, fresh }, { deadline, signal });
    const result = await client.waitFor('scan', job, { deadline, signal });
    if (result.value?.id !== job.id) throw new WolfError('response_contract_invalid');
    if (result.outcome === 'open') return { exitCode: 2, outcome: 'open', ...identity, job_id: job.id, state: result.value.state,
      error: result.error ?? publicError(new WolfError('client_budget_exhausted', { temporary: true })),
      resume: 'Use this logical_run_id and exact selection again, or poll job_id. Do not generate a new key.' };
    if (result.value.kind !== kind || result.value.target !== identity.target) throw new WolfError('response_contract_invalid');
    job = result.value;
    const summary = summarizeJob(job), gate = qualityGate(summary, minimumScore);
    return { exitCode: gate.passed ? 0 : 1, outcome: 'finished', ...identity, job_id: job.id,
      gate: { ...gate, minimum_score: minimumScore }, summary };
  } catch (error) {
    const safe = publicError(error), open = safe.temporary || safe.uncertain;
    return { exitCode: open ? 2 : 1, outcome: open ? 'open' : 'error', ...identity,
      ...(job?.id ? { job_id: job.id } : {}), error: safe,
      ...(open ? { resume: 'Repeat the SAME logical_run_id, kind, target and selection. Keep the request_key unchanged; acceptance may already have occurred.' } : {}) };
  }
}

export async function cli(env = process.env, write = value => process.stdout.write(`${JSON.stringify(value)}\n`)) {
  const { configuration } = await import('./config.mjs');
  const { redact } = await import('./errors.mjs');
  const config = configuration(env);
  if (env.WOLF_AGENTS_MIN_SCORE !== undefined && !env.WOLF_AGENTS_MIN_SCORE.trim()) throw new WolfError('ci_configuration_invalid');
  if (env.WOLF_AGENTS_FRESH !== undefined && !['true', 'false'].includes(env.WOLF_AGENTS_FRESH)) throw new WolfError('ci_configuration_invalid');
  const send = value => write(redact(value, config.token));
  const result = await runCi({ client: new WolfClient(config), runId: env.WOLF_AGENTS_RUN_ID,
    kind: env.WOLF_AGENTS_KIND, target: env.WOLF_AGENTS_TARGET,
    fresh: env.WOLF_AGENTS_FRESH === undefined ? true : env.WOLF_AGENTS_FRESH === 'true',
    minimumScore: Number(env.WOLF_AGENTS_MIN_SCORE ?? 80), budgetMs: Number(env.WOLF_AGENTS_BUDGET_SECONDS ?? 120) * 1000,
    onPrepared: value => send({ event: 'request_prepared', ...value }) });
  send(result); return result.exitCode;
}
