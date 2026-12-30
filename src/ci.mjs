import { WolfClient, requestKey, WolfError, publicError, MAX_SCAN_WAIT_MS, scanProgress, UUID } from './client.mjs';
import { gradeOrder, summarizeJob, qualityGate, queuePlace, releaseMessage } from './summary.mjs';
import { normalizeIdentityTarget } from './target.mjs';
import { admissionDetail, publicRecord, scanProblem, scanStartRefusal } from './errors.mjs';

export { normalizeIdentityTarget } from './target.mjs';

export function ciIdentity({ runId, kind, target, fresh = true }) {
  if (typeof runId !== 'string' || !runId || runId.length > 256 || /[\u0000-\u001f\u007f]/u.test(runId)) throw new WolfError('logical_run_id_required');
  const normalizedTarget = normalizeIdentityTarget(kind, target);
  const identity = { contract: 'wolf-ci-run-1', logical_run_id: runId, operation: 'scan', kind, target: normalizedTarget, selection: { fresh } };
  return { ...identity, request_key: requestKey(identity) };
}

/** Exit 0 = complete supported measurement passed the threshold and has no
 * grade F; 1 = failed/gate failed; 2 = open/uncertain. Never start another logical job on an unclear result. */
export async function runCi(options) {
  return publicRecord(await measure(options));
}

function pending(job, error) {
  const progress = scanProgress(job);
  if (error) delete progress.estimated_wait_minutes;
  const seconds = Math.max(progress.poll_after_seconds ?? 0, error?.retry_after_seconds ?? 0, error ? 15 : 0);
  const position = progress.queue_position, running = progress.queue_state === 'running', held = job.state === 'recovery_held';
  const de = position ? queuePlace(progress, 'de') : running ? 'In Bearbeitung.' : held ? 'Wiederherstellung läuft.' : 'Auftrag angenommen.';
  const en = position ? queuePlace(progress, 'en') : running ? 'Processing.' : held ? 'On hold for recovery.' : 'Job accepted.';
  return { state: job.state, ...progress, poll_after_seconds: seconds, ...(error ? { last_known: true } : {}),
    message: {
      de: `${error ? 'Abruf fehlgeschlagen. Letzter bekannter Stand. ' : ''}${de} Noch keine Entscheidung. Frühestens in ${seconds} Sekunden denselben Auftrag abrufen. Nicht neu starten.`,
      en: `${error ? 'Read failed. Last known status. ' : ''}${en} No verdict yet. Wait at least ${seconds} seconds before reading the same job. Do not start a new check.`,
    } };
}

function failureMessage(error, reading) {
  const message = locale => {
    const de = locale === 'de', seconds = error.retry_after_seconds;
    const reason = reading ? (de ? 'Abruf fehlgeschlagen. Nicht neu starten.' : 'Read failed. Do not start a new check.')
      : error.uncertain ? (de ? 'Annahme unklar. Nur dieselbe Anfrage wiederholen.' : 'Acceptance unclear. Repeat only the original request.')
      : scanStartRefusal(error) ? (de ? 'Kein neuer Check angenommen.' : 'No new check was accepted.') : '';
    const delay = seconds > 0 ? (de ? `Frühestens in ${seconds} Sekunden erneut versuchen.` : `Wait at least ${seconds} seconds before retrying.`) : '';
    return [reason, reading ? scanProblem(error.code, locale) : admissionDetail(error, locale), delay].filter(Boolean).join(' ');
  };
  return message('en') ? { message: { de: message('de'), en: message('en') } } : {};
}

// A checkpoint stores no URL, account credential or result. Treat a process
// killed after request_prepared as possibly having sent the request.
function checkpoint(identity, saved) {
  const now = Date.now();
  if (saved === undefined) return { request_key: identity.request_key, first_attempt_ms: now, job_id: null, uncertain: false };
  const { request_key, first_attempt_ms, job_id, uncertain } = saved ?? {};
  if (request_key !== identity.request_key || !Number.isSafeInteger(first_attempt_ms) || first_attempt_ms < 1 || first_attempt_ms > now
      || typeof uncertain !== 'boolean' || (job_id !== null && (typeof job_id !== 'string' || !UUID.test(job_id) || uncertain)))
    throw new WolfError('ci_continuation_invalid');
  // The portal may remove the replay record seven days after completion.
  // Allow for a one-minute cache hit and the entire POST retry window.
  if (!job_id && now - first_attempt_ms >= 7 * 86400_000 - (identity.selection.fresh ? 30_000 : 90_000))
    throw new WolfError('ci_continuation_expired');
  return { request_key, first_attempt_ms, job_id, uncertain };
}

async function measure({ client, runId, kind, target, fresh = true, minimumScore = 80, minimumGrade, budgetMs = 120_000,
  signal, continuation, onPrepared = () => {} }) {
  if (!Number.isFinite(minimumScore) || minimumScore < 0 || minimumScore > 1000 || (minimumGrade !== undefined && !gradeOrder.includes(minimumGrade)) || !Number.isInteger(budgetMs) || budgetMs < 1 || budgetMs > MAX_SCAN_WAIT_MS)
    throw new WolfError('ci_configuration_invalid');
  const identity = ciIdentity({ runId, kind, target, fresh });
  const saved = checkpoint(identity, continuation);
  let id = saved.job_id;
  const record = (uncertain = false) => ({ ...identity, ...(id ? { job_id: id } : {}),
    continuation: { ...saved, job_id: id, uncertain } });
  // Available before the very first mutating request, also reproducible after a restart.
  // Only the copy for display changes. Requests and replay still bind the full URL.
  await onPrepared(publicRecord(record(!id)));
  const deadline = Date.now() + budgetMs;
  let job;
  try {
    const request = { deadline: Math.min(deadline, Date.now() + 30_000), signal };
    if (id) {
      job = await client.getJob(id, request);
      if (job.id !== id || job.kind !== kind || job.target !== identity.target) throw new WolfError('response_contract_invalid');
    } else {
      job = await client.startScan({ request_key: identity.request_key, kind, target: identity.target, fresh }, request);
      id = job.id;
    }
    const result = await client.waitFor('scan', job, { deadline, signal });
    if (result.value?.id !== job.id) throw new WolfError('response_contract_invalid');
    if (result.outcome === 'open') return { exitCode: 2, outcome: 'open', ...record(), ...pending(result.value, result.error),
      error: result.error ?? publicError(new WolfError('client_budget_exhausted', { temporary: true })),
      resume: 'Set WOLF_AGENTS_RESUME to the continuation JSON with the original inputs to read this job_id only.' };
    if (result.value.kind !== kind || result.value.target !== identity.target) throw new WolfError('response_contract_invalid');
    job = result.value;
    const summary = summarizeJob(job), gate = qualityGate(summary, minimumScore, minimumGrade);
    if (summary.measurement.message) gate.message = summary.measurement.message;
    return { exitCode: gate.passed ? 0 : 1, outcome: 'finished', ...record(),
      ...(job.state === 'released' ? { message: { de: releaseMessage(summary.error_code, 'de'), en: releaseMessage(summary.error_code, 'en') } } : {}),
      gate: { ...gate, minimum_score: minimumScore, ...(minimumGrade === undefined ? {} : { minimum_grade: minimumGrade }) }, summary };
  } catch (error) {
    const safe = publicError(error);
    if (!id && saved.uncertain) safe.uncertain = true;
    const open = safe.temporary || safe.uncertain;
    return { exitCode: open ? 2 : 1, outcome: open ? 'open' : 'error', ...record(!id && safe.uncertain),
      error: safe, ...failureMessage(safe, !!id),
      ...(open ? { resume: id ? 'Read the same job_id using WOLF_AGENTS_RESUME. Do not start a new scan.'
        : 'Set WOLF_AGENTS_RESUME to the continuation JSON. Repeat the SAME logical_run_id, kind, target and selection.' } : {}) };
  }
}

export async function cli(env = process.env, write = value => process.stdout.write(`${JSON.stringify(value)}\n`)) {
  const { configuration } = await import('./config.mjs');
  const { redact } = await import('./errors.mjs');
  const config = configuration(env);
  if (env.WOLF_AGENTS_MIN_SCORE !== undefined && !env.WOLF_AGENTS_MIN_SCORE.trim()) throw new WolfError('ci_configuration_invalid');
  if (env.WOLF_AGENTS_FRESH !== undefined && !['true', 'false'].includes(env.WOLF_AGENTS_FRESH)) throw new WolfError('ci_configuration_invalid');
  if (env.WOLF_AGENTS_BUDGET_SECONDS !== undefined && !/^[1-9]\d{0,3}$/u.test(env.WOLF_AGENTS_BUDGET_SECONDS))
    throw new WolfError('ci_configuration_invalid');
  const send = value => write(redact(value, config.token));
  let continuation;
  if (env.WOLF_AGENTS_RESUME !== undefined) {
    try { continuation = JSON.parse(env.WOLF_AGENTS_RESUME); }
    catch { throw new WolfError('ci_continuation_invalid'); }
  }
  const result = await runCi({ client: new WolfClient(config), runId: env.WOLF_AGENTS_RUN_ID, continuation,
    kind: env.WOLF_AGENTS_KIND, target: env.WOLF_AGENTS_TARGET,
    fresh: env.WOLF_AGENTS_FRESH === undefined ? true : env.WOLF_AGENTS_FRESH === 'true',
    minimumScore: Number(env.WOLF_AGENTS_MIN_SCORE ?? 80), minimumGrade: env.WOLF_AGENTS_MIN_GRADE?.trim(), budgetMs: Number(env.WOLF_AGENTS_BUDGET_SECONDS ?? 120) * 1000,
    onPrepared: value => send({ event: 'request_prepared', ...value }) });
  send(result); return result.exitCode;
}
