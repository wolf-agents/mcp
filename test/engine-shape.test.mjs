// Regression tests against the result form the platform engines really produce.
//
// Provenance of test/fixtures/engine/*.json: each file is one complete result
// envelope, written by a generator in the platform's source repository. The
// generator calls the platform's own Web, API and e-mail measurement engines and
// its envelope builder, at the state in which the Web catalog is 1.15, the
// e-mail catalog 1.12 and the API catalog 1.7. Only the network boundary is
// synthetic: HTTP exchanges, DNS answers and the SMTP probe answer from small
// tables (reserved `.test` names, documentation addresses). Analyzers, scoring,
// reliability assessment and envelope are unmodified engine code. Nothing in a
// fixture is edited by hand: `result` is the engine result, `envelope` the
// envelope the platform builds around it. The Web fixtures feed the engine the response
// headers and TLS analysis of the laboratory measurement in web-catalog-1.9.json.
// `note` says what each run exercised; `chargeable` is the settlement the
// platform derives: it completes and charges a job only when that is true. An
// incomplete measurement of the target is delivered free of charge.
//
// These are not live measurements. A laboratory run per scanner kind still has
// to confirm the same form end to end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { answerJob, summarizeJob, qualityGate, supportedVersions } from '../src/summary.mjs';
import { runCi } from '../src/ci.mjs';
import { WolfError } from '../src/errors.mjs';
import { sha256 } from '../src/files.mjs';

const names = ['api-hardened', 'api-authenticated', 'api-incomplete', 'api-unreachable',
  'email-sending', 'email-two-mx', 'email-smtp-unavailable', 'email-non-sending', 'email-resolver-failure',
  'web-complete', 'web-legacy-tls-undetermined', 'web-resolver-failure', 'web-http-unanswered'];
const fixtures = Object.fromEntries(await Promise.all(names.map(async name =>
  [name, JSON.parse(await readFile(new URL(`./fixtures/engine/${name}.json`, import.meta.url), 'utf8'))])));
// A fixture keeps the result as an object beside its envelope. Serialized again
// it is exactly the string the envelope's digest was computed over.
const jobOf = envelope => ({ id: envelope.id, kind: envelope.kind, state: 'complete', target: envelope.target, quota_state: 'charged', result: envelope });
const raw = name => structuredClone(fixtures[name].result);
const job = name => jobOf({ ...fixtures[name].envelope, json: JSON.stringify(fixtures[name].result) });
/** The same envelope around a changed result, as the platform would stamp it. */
function changed(name, change, versions = {}) {
  const envelope = fixtures[name].envelope, json = JSON.stringify(change(raw(name)));
  return jobOf({ ...envelope, json, digest: sha256(json), versions: { ...envelope.versions, ...versions } });
}
const summary = name => summarizeJob(job(name));
const blocked = value => {
  const gate = qualityGate(value, 0);
  assert.equal(value.measurement.complete_for_gate, false);
  assert.deepEqual(gate, { passed: false, reason: 'measurement_incomplete_or_unsupported' });
};

test('every fixture is an intact envelope in a version this release reads', () => {
  for (const name of names) {
    const { envelope, chargeable } = fixtures[name], result = raw(name), supported = supportedVersions[envelope.kind];
    assert.equal(envelope.digest, sha256(job(name).result.json), name);
    assert.equal(envelope.versions.model, supported.model, name);
    assert.ok(supported.catalogs.includes(envelope.versions.catalog), name);
    assert.equal(result.catalogVersion, envelope.versions.catalog, name);
    assert.equal(chargeable, result.scanReliability !== 'low', name);
    assert.equal(summary(name).measurement.integrity_verified, true, name);
  }
  assert.equal(fixtures['web-complete'].envelope.versions.catalog, '1.15');
  assert.equal(fixtures['api-hardened'].envelope.versions.catalog, '1.7');
  assert.equal(fixtures['email-sending'].envelope.versions.catalog, '1.12');
  for (const [name, catalog] of [['web-complete', '1.14'], ['web-complete', '1.13'], ['api-hardened', '1.6'], ['email-sending', '1.11']]) {
    const saved = changed(name, value => ({ ...value, catalogVersion: catalog }), { catalog });
    const reopened = summarizeJob(saved);
    assert.equal(reopened.measurement.supported_schema, true);
    assert.equal(reopened.assessment.score, summary(name).assessment.score);
    assert.equal(reopened.assessment.grade, summary(name).assessment.grade);
  }
});

test('the raw measurement belongs to the target and time in its envelope', () => {
  for (const name of ['api-hardened', 'web-complete', 'email-sending']) {
    const field = name === 'email-sending' ? 'domain' : 'url';
    for (const change of [{ [field]: 'other.example.test' }, { scanTime: '2000-01-01T00:00:00.000Z' }]) {
      const summary = summarizeJob(changed(name, value => ({ ...value, ...change })));
      blocked(summary);
      assert.equal(summary.assessment, null);
      assert.deepEqual(summary.findings, []);
      assert.deepEqual(summary.measurement.missing_measurements, ['measurement_identity']);
    }
  }
});

test('API: a complete engine result passes although no analyzer carries requestFailed', () => {
  const result = raw('api-hardened');
  for (const key of ['cors', 'rateLimit', 'serverInfo', 'httpMethods', 'apiHeaders', 'errorHandling'])
    assert.equal(Object.hasOwn(result[key], 'requestFailed'), false, key);
  const value = summary('api-hardened');
  assert.equal(value.measurement.complete_for_gate, true);
  assert.deepEqual(value.measurement.missing_measurements, []);
  assert.deepEqual(value.measurement.not_evaluated, []);
  assert.deepEqual({ score: value.assessment.score, grade: value.assessment.grade }, { score: result.score.finalScore, grade: result.grade.grade });
  assert.deepEqual(qualityGate(value, 80), { passed: true, reason: 'threshold_met' });
});

test('API: findings keep the engine titles and recommendations; a 401 on the error probe is disclosed, not a gap', () => {
  const result = raw('api-authenticated'), value = summary('api-authenticated');
  assert.equal(result.errorHandling.wasAborted, true);
  assert.equal(result.scanReliability, 'normal');
  assert.equal(value.measurement.complete_for_gate, true);
  assert.deepEqual(value.measurement.not_evaluated, [{ check: 'errorHandling', reason: 'http_401' }]);
  assert.equal(value.findings_total, result.allFindings.length);
  assert.ok(value.findings_total > 0);
  for (const [index, finding] of value.findings.entries()) {
    assert.equal(finding.id, result.allFindings[index].id);
    assert.equal(finding.status, result.allFindings[index].severity);
    assert.equal(finding.title, result.allFindings[index].technical.title);
  }
  assert.equal(value.recommendations[0].text, result.allFindings[0].technical.recommendation.slice(0, 240));
  assert.equal(value.assessment.score, result.score.finalScore);
  assert.deepEqual(qualityGate(value, result.score.finalScore), { passed: true, reason: 'threshold_met' });
  assert.deepEqual(qualityGate(value, result.score.finalScore + 1), { passed: false, reason: 'below_threshold' });
});

test('API: unreliable, unreachable, skipped or partly evaluated analyzers never pass', () => {
  assert.equal(raw('api-incomplete').errorHandling.measurementIncomplete, true);
  const incomplete = summary('api-incomplete');
  blocked(incomplete);
  assert.ok(incomplete.measurement.missing_measurements.includes('errorHandling.measurementIncomplete'));
  assert.ok(incomplete.measurement.missing_measurements.includes('scanReliability'));
  assert.equal(raw('api-unreachable').httpMethods.requestFailed, true);
  const unreachable = summary('api-unreachable');
  blocked(unreachable);
  assert.ok(unreachable.measurement.missing_measurements.includes('httpMethods.requestFailed'));
  // The same markers block even if a result claimed to be reliable.
  for (const change of [
    result => ({ ...result, scanReliability: 'normal' }),
    result => ({ ...result, scanReliability: undefined }),
  ]) { blocked(summarizeJob(changed('api-incomplete', change))); blocked(summarizeJob(changed('api-unreachable', change))); }
  blocked(summarizeJob(changed('api-hardened', result => ({ ...result, cors: { ...result.cors, skipped: true } }))));
  blocked(summarizeJob(changed('api-hardened', result => ({ ...result, rateLimit: undefined }))));
  blocked(summarizeJob(changed('api-hardened', result => ({ ...result, score: {} }))));
  // Only the engine's 401/403 case is a disclosed non-evaluation.
  blocked(summarizeJob(changed('api-authenticated', result => ({ ...result, errorHandling: { ...result.errorHandling, statusCode: 500 } }))));
  blocked(summarizeJob(changed('api-authenticated', result => ({ ...result, cors: { ...result.cors, wasAborted: true } }))));
});

test('E-mail: complete results pass although evidence is absent on several checks', () => {
  for (const name of ['email-sending', 'email-two-mx']) {
    const result = raw(name), value = summary(name);
    assert.ok(result.checks.some(check => !check.evidence), name);
    assert.equal(value.measurement.complete_for_gate, true, name);
    assert.deepEqual(value.measurement.missing_measurements, [], name);
    assert.deepEqual(value.assessment, { source: 'platform_engine', score: result.totalScore, grade: result.grade,
      max_score: result.maxScore, measured_max_score: result.measuredMaxScore, catalog: '1.12', model: '1.10',
      version_supported: true, comparable_only_with_same_kind_and_versions: true }, name);
    assert.equal(value.findings_total, result.checks.length, name);
    assert.deepEqual(value.findings[1], { id: 'SPF', status: result.checks[1].status, evidence_assessment: null, title: result.checks[1].headline }, name);
    assert.deepEqual(qualityGate(value, result.totalScore), { passed: true, reason: 'threshold_met' }, name);
    assert.deepEqual(qualityGate(value, result.totalScore + 1), { passed: false, reason: 'below_threshold' }, name);
  }
});

test('E-mail: optional checks the engine could not assess are disclosed and do not block', () => {
  // Unsigned zone: DANE has no prerequisite. Not a failed measurement.
  assert.deepEqual(summary('email-sending').measurement.not_evaluated,
    [{ check: 'DANE', reason: 'dnssec_prerequisite_missing' }, { check: 'CAA', reason: 'caa_inheritance_unchecked' }]);
  // With two mail servers of equal preference the engine marks the aggregated
  // DANE check _queryFailed although every query was answered.
  const dane = raw('email-two-mx').checks.find(check => check.name === 'DANE');
  assert.equal(dane._queryFailed, true);
  assert.deepEqual(summary('email-two-mx').measurement.not_evaluated[0], { check: 'DANE', reason: 'mx_path_incomplete' });
  // The SMTP probe was unavailable; the engine keeps the scan reliable.
  const probe = raw('email-smtp-unavailable'), value = summary('email-smtp-unavailable');
  assert.equal(probe.scanReliability, 'normal');
  assert.equal(value.measurement.complete_for_gate, true);
  assert.deepEqual(value.measurement.not_evaluated.map(item => item.check), ['DANE', 'SMTP-TLS', 'CAA', 'SMTP-Zertifikat']);
  // An unassessed optional check earns no points: it lowers the score, never raises it.
  assert.ok(probe.totalScore < raw('email-sending').totalScore);
  assert.ok(value.assessment.measured_max_score < summary('email-sending').assessment.measured_max_score);
});

test('E-mail: a domain that sends no mail uses the short engine form and passes on its own scale', () => {
  const result = raw('email-non-sending'), value = summary('email-non-sending');
  assert.equal(result.nonSendingDomain, true);
  for (const absent of ['scanReliability', 'measuredMaxScore']) assert.equal(Object.hasOwn(result, absent), false, absent);
  assert.equal(value.measurement.complete_for_gate, true);
  assert.equal(value.measurement.reliability, null);
  assert.deepEqual({ score: value.assessment.score, max: value.assessment.max_score, grade: value.assessment.grade },
    { score: result.totalScore, max: result.maxScore, grade: result.grade });
  assert.deepEqual(qualityGate(value, result.totalScore), { passed: true, reason: 'threshold_met' });
  blocked(summarizeJob(changed('email-non-sending', value => ({ ...value, checks: value.checks.map((check, index) => index ? check : { ...check, _queryFailed: true }) }))));
  blocked(summarizeJob(changed('email-non-sending', value => ({ ...value, scanReliability: 'low' }))));
  blocked(summarizeJob(changed('email-non-sending', value => ({ ...value, checks: [] }))));
});

test('E-mail: an unmeasured base check or an unreliable scan never passes', () => {
  const failed = summary('email-resolver-failure');
  assert.equal(raw('email-resolver-failure').scanReliability, 'low');
  blocked(failed);
  assert.deepEqual(failed.measurement.missing_measurements, ['checks.DMARC', 'scanReliability']);
  const base = (name, change) => result => ({ ...result, checks: result.checks.map(check => check.name === name ? { ...check, ...change } : check) });
  for (const name of ['MX', 'SPF', 'DKIM', 'DMARC', 'MTA-STS', 'TLS-RPT']) {
    blocked(summarizeJob(changed('email-sending', base(name, { _queryFailed: true }))));
    blocked(summarizeJob(changed('email-sending', base(name, { evidence: { assessment: 'unknown', reason: 'dns_error' } }))));
    blocked(summarizeJob(changed('email-sending', result => ({ ...result, checks: result.checks.filter(check => check.name !== name) }))));
  }
  blocked(summarizeJob(changed('email-sending', result => ({ ...result, scanReliability: 'low' }))));
  blocked(summarizeJob(changed('email-sending', result => ({ ...result, scanReliability: undefined }))));
  blocked(summarizeJob(changed('email-sending', result => ({ ...result, measuredMaxScore: undefined }))));
  blocked(summarizeJob(changed('email-sending', result => ({ ...result, totalScore: undefined }))));
});

test('Web catalog 1.15: grade, findings and gate follow the engine result', () => {
  const result = raw('web-complete'), value = summary('web-complete');
  assert.deepEqual({ status: result.ssl.legacyTLSProbeStatus, reason: result.ssl.legacyTLSProbeReason }, { status: 'not_supported', reason: 'protocol_rejected' });
  assert.equal(value.measurement.version_status, 'supported');
  assert.equal(value.measurement.supported_schema, true);
  assert.equal(value.measurement.complete_for_gate, true);
  assert.deepEqual(value.measurement.not_evaluated, []);
  assert.deepEqual({ score: value.assessment.score, grade: value.assessment.grade, catalog: value.assessment.catalog },
    { score: result.score.totalScore, grade: result.grade.grade, catalog: '1.15' });
  assert.equal(value.findings_total, result.headers.length);
  assert.deepEqual(value.findings.map(item => item.id), result.headers.map(item => item.checkId));
  assert.ok(value.findings.every((item, index) => item.title === result.headers[index].title_de && item.status === result.headers[index].status));
  assert.ok(value.recommendations.length > 0);
  assert.deepEqual(qualityGate(value, result.score.totalScore), { passed: true, reason: 'threshold_met' });
  assert.deepEqual(qualityGate(value, result.score.totalScore + 1), { passed: false, reason: 'below_threshold' });
  // The engine reports an undetermined legacy TLS probe without a deduction.
  const undetermined = summary('web-legacy-tls-undetermined');
  assert.equal(undetermined.measurement.complete_for_gate, true);
  assert.deepEqual(undetermined.measurement.not_evaluated, [{ check: 'ssl.legacyTLS', reason: 'local_policy' }]);
  assert.equal(undetermined.assessment.score, value.assessment.score);
});

test('Web: an http:// address without a usable answer is named and does not block', () => {
  const value = summary('web-http-unanswered');
  assert.equal(value.measurement.complete_for_gate, true);
  assert.deepEqual(value.measurement.missing_measurements, []);
  assert.deepEqual(value.measurement.not_evaluated,
    [{ check: 'redirects.http_probe', reason: 'no_usable_answer', address: 'http://web4.portalfixture.test' }]);
  // The engine asks the entered and the final host; both can stay silent.
  const both = summarizeJob(changed('web-http-unanswered', result => ({ ...result,
    redirects: { ...result.redirects, httpUnanswered: ['http://fixture.test', 'http://www.fixture.test'] } })));
  assert.deepEqual(both.measurement.not_evaluated.map(item => item.address), ['http://fixture.test', 'http://www.fixture.test']);
});

test('Web catalog 1.15: unobserved probes never pass', () => {
  const failed = summary('web-resolver-failure');
  assert.equal(raw('web-resolver-failure').scanReliability, 'normal');
  blocked(failed);
  assert.deepEqual(failed.measurement.missing_measurements, ['dns.caa._queryFailed', 'dns.dnssec._queryFailed']);
  for (const change of [
    result => ({ ...result, scanReliability: 'low' }),
    result => ({ ...result, supplementaryMeasurements: { ...result.supplementaryMeasurements, securityTxt: 'failed' } }),
    result => ({ ...result, supplementaryMeasurements: { ...result.supplementaryMeasurements, dns: 'failed' } }),
    result => ({ ...result, redirects: { ...result.redirects, wwwChecked: false, wwwNormalized: false, wwwNotApplicable: false } }),
    result => ({ ...result, ssl: { success: false, error: 'DNS resolution timeout' } }),
    result => ({ ...result, ssl: { ...result.ssl, certificateTransparency: { success: false, error: 'CT measurement budget exhausted' } } }),
    result => ({ ...result, stackDetected: { ...result.stackDetected, detectionFailed: true } }),
    result => ({ ...result, measurementScope: undefined }),
    result => ({ ...result, hsts: { ...result.hsts, preloadReference: { status: 'not_checked', reason: 'stale' } } }),
    result => ({ ...result, headers: [] }),
  ]) blocked(summarizeJob(changed('web-complete', change)));
});

test('only actual measurements count, not empty sections or incomplete non-sending results', () => {
  for (const name of ['SPF-Härtung', 'DMARC-Härtung', 'Null MX']) {
    blocked(summarizeJob(changed('email-non-sending', result => ({
      ...result, checks: result.checks.filter(check => check.name !== name),
    }))));
  }
  blocked(summarizeJob(changed('email-non-sending', result => ({ ...result, checks: Array(3).fill(result.checks[0]) }))));
  blocked(summarizeJob(changed('email-sending', result => ({ ...result, maxScore: undefined }))));
  blocked(summarizeJob(changed('api-hardened', result => ({ ...result, cors: {} }))));
  blocked(summarizeJob(changed('api-hardened', result => ({ ...result, errorHandling: { quality: 'not_tested' } }))));
  blocked(summarizeJob(changed('web-complete', result => ({ ...result, headers: [null] }))));
  blocked(summarizeJob(changed('web-complete', result => ({ ...result, grade: { grade: '' } }))));
});

test('raw response headers do not define engine measurement status', () => {
  const value = summarizeJob(changed('web-complete', result => ({ ...result, rawHeaders: { ...result.rawHeaders, status: 'unknown' } })));
  assert.deepEqual(value.measurement.missing_measurements, []);
  assert.equal(qualityGate(value, 71).passed, true);
});

test('an unknown version is reported as unknown, relayed as the platform stated it, and never passes', () => {
  // A later catalog: envelope and result agree, this release does not know it.
  const later = summarizeJob(changed('web-complete', result => ({ ...result, catalogVersion: '1.99' }), { catalog: '1.99' }));
  assert.equal(later.measurement.version_status, 'unknown_version');
  assert.equal(later.measurement.supported_schema, false);
  assert.equal(later.measurement.complete_for_gate, false);
  assert.equal(later.measurement.versions.catalog, '1.99');
  assert.deepEqual(later.measurement.missing_measurements, []);
  assert.deepEqual({ score: later.assessment.score, grade: later.assessment.grade, catalog: later.assessment.catalog, supported: later.assessment.version_supported },
    { score: raw('web-complete').score.totalScore, grade: raw('web-complete').grade.grade, catalog: '1.99', supported: false });
  assert.equal(later.findings_total, raw('web-complete').headers.length);
  assert.deepEqual(qualityGate(later, 0), { passed: false, reason: 'unknown_version' });
  for (const [name, versions] of [['api-hardened', { model: '2.0' }], ['email-sending', { model: '1.11' }], ['web-complete', { model: '1.5' }]]) {
    const value = summarizeJob(changed(name, result => result, versions));
    assert.equal(value.measurement.version_status, 'unknown_version', name);
    assert.equal(value.assessment.version_supported, false, name);
    assert.deepEqual(qualityGate(value, 0), { passed: false, reason: 'unknown_version' }, name);
  }
  // Envelope and result disagree, or the envelope states no version: nothing is relayed.
  for (const versions of [{ catalog: '1.9' }, { catalog: undefined }, { model: undefined }, { publicSource: undefined }]) {
    const value = summarizeJob(changed('web-complete', result => result, versions));
    assert.equal(value.measurement.version_status, 'inconsistent');
    assert.equal(value.assessment, null);
    assert.deepEqual(value.findings, []);
    blocked(value);
  }
});

test('unsupported results explain how to reopen the same job without a new scan', async () => {
  for (const name of ['web-complete', 'email-sending', 'api-hardened']) {
    const future = changed(name, value => ({ ...value, catalogVersion: '1.99' }), { catalog: '1.99' });
    const conflict = changed(name, value => value, { catalog: '1.99' });
    for (const value of [future, conflict]) {
      const ci = await runCi({ runId: 'version-warning', kind: value.kind, target: value.target, minimumScore: 0,
        client: { startScan: async () => value, waitFor: async () => ({ outcome: 'finished', value }) } });
      assert.equal(ci.exitCode, 1);
      assert.equal(ci.gate.passed, false);
      for (const locale of ['de', 'en']) {
        const reply = answerJob(value, locale);
        const message = reply.measurement.message?.[locale];
        assert.match(message ?? '', /scan_status/u);
        assert.match(message, locale === 'de' ? /keinen neuen Check/iu : /do not start a new check/iu);
        assert.match(message, value === future ? /aktualisieren|update/iu : /Support/u);
        assert.deepEqual(ci.gate.message, reply.measurement.message);
        assert.equal(reply.measurement.complete_for_gate, false);
        assert.ok(reply.findings.every(row => !row.next_step && row.deduction === undefined));
        if (value === future) {
          assert.equal(reply.assessment.version_supported, false);
          assert.equal(reply.assessment.grade, summary(name).assessment.grade);
          // Only relay the recorded findings. Never synthesize passed areas using an old rule.
          assert.equal(reply.findings_total, summarizeJob(value).findings_total);
        } else assert.equal(reply.assessment, null);
      }
    }
    assert.equal(answerJob(job(name)).measurement.message, undefined);
  }
});

test('a changed result, another job or another target is not summarized', () => {
  const original = job('web-complete');
  assert.ok(original.result.json.includes('"totalScore":71'));
  for (const tampered of [
    { ...original, result: { ...original.result, json: original.result.json.replace('"totalScore":71', '"totalScore":99') } },
    { ...original, id: '0a6f7c1e-4b1d-4f0a-9c55-3d2e1f0a0099' },
    { ...original, target: 'https://other.portalfixture.test/' },
    { ...original, kind: 'api' },
  ]) {
    const value = summarizeJob(tampered);
    assert.equal(value.measurement.integrity_verified, false);
    assert.equal(value.assessment, null);
    assert.equal(qualityGate(value, 0).passed, false);
  }
});

test('CI exit codes: 0 passed, 1 failed or not judgeable, 2 open', async () => {
  const targets = { web: 'https://web.portalfixture.test/', api: 'https://api.fixture.test/v1', email: 'fixture.test' };
  // The start answer is a reservation; polling returns the finished job.
  const client = value => ({
    startScan: async () => ({ id: value.id, kind: value.kind, state: 'reserved', target: value.target }),
    waitFor: async () => ({ outcome: 'finished', value }),
    getJob: async () => value,
  });
  const ci = (value, minimumScore) => runCi({ client: client(value), runId: 'engine-shape-001', kind: value.kind, target: value.target, minimumScore });
  for (const [name, score] of [['web-complete', 71], ['api-hardened', 100], ['api-authenticated', 77.8], ['email-sending', 114], ['email-smtp-unavailable', 98], ['email-non-sending', 30]]) {
    const passed = await ci(job(name), score);
    assert.deepEqual({ exitCode: passed.exitCode, outcome: passed.outcome, gate: passed.gate }, { exitCode: 0, outcome: 'finished',
      gate: { passed: true, reason: 'threshold_met', minimum_score: score } }, name);
    const below = await ci(job(name), score + 1);
    assert.deepEqual({ exitCode: below.exitCode, gate: below.gate.reason }, { exitCode: 1, gate: 'below_threshold' }, name);
  }
  for (const name of ['api-incomplete', 'api-unreachable', 'email-resolver-failure', 'web-resolver-failure']) {
    const incomplete = await ci(job(name), 0);
    assert.deepEqual({ exitCode: incomplete.exitCode, gate: incomplete.gate.reason }, { exitCode: 1, gate: 'measurement_incomplete_or_unsupported' }, name);
  }
  const unknown = await ci(changed('web-complete', result => ({ ...result, catalogVersion: '1.99' }), { catalog: '1.99' }), 0);
  assert.deepEqual({ exitCode: unknown.exitCode, gate: unknown.gate.reason, status: unknown.summary.measurement.version_status },
    { exitCode: 1, gate: 'unknown_version', status: 'unknown_version' });
  // An incomplete measurement arrives released and free: findings and reason, but no score, no grade and no pass.
  const partial = await ci({ ...job('web-resolver-failure'), state: 'released', quota_state: 'released', error_code: 'scan_incomplete',
    limitation: { reason: 'supplementary_measurement_failed', text: { de: 'Ein Teil fehlt.', en: 'A part is missing.' } } }, 0);
  assert.deepEqual({ exitCode: partial.exitCode, gate: partial.gate.reason }, { exitCode: 1, gate: 'measurement_incomplete_or_unsupported' });
  assert.equal(partial.summary.assessment, null);
  assert.ok(partial.summary.findings.length > 0);
  assert.deepEqual(partial.summary.limitation, { reason: 'supplementary_measurement_failed', text: { de: 'Ein Teil fehlt.', en: 'A part is missing.' } });
  // Released never passes, even around a measurement this client would judge complete.
  const contradictory = await ci({ ...job('api-hardened'), state: 'released', quota_state: 'released', error_code: 'scan_incomplete' }, 0);
  assert.deepEqual({ passed: contradictory.gate.passed, assessment: contradictory.summary.assessment }, { passed: false, assessment: null });
  // Something other than the target answered: released without a result or a charge.
  const released = await ci({ ...job('api-incomplete'), state: 'released', quota_state: 'released', result: null, error_code: 'scan_incomplete' }, 0);
  assert.deepEqual({ exitCode: released.exitCode, gate: released.gate.reason, error: released.summary.error_code },
    { exitCode: 1, gate: 'measurement_incomplete_or_unsupported', error: 'scan_incomplete' });
  const open = await runCi({ client: { startScan: async () => ({ id: job('web-complete').id, state: 'reserved' }),
    waitFor: async (_, initial) => ({ outcome: 'open', value: initial }) }, runId: 'engine-shape-002', kind: 'web', target: targets.web });
  assert.deepEqual({ exitCode: open.exitCode, outcome: open.outcome }, { exitCode: 2, outcome: 'open' });
  const uncertain = await runCi({ client: { startScan: async () => { throw new WolfError('transport_unavailable', { temporary: true, uncertain: true }); } },
    runId: 'engine-shape-003', kind: 'web', target: targets.web });
  assert.deepEqual({ exitCode: uncertain.exitCode, outcome: uncertain.outcome }, { exitCode: 2, outcome: 'open' });
  const rejected = await runCi({ client: { startScan: async () => { throw new WolfError('paid_period_required', { status: 402 }); } },
    runId: 'engine-shape-004', kind: 'web', target: targets.web });
  assert.deepEqual({ exitCode: rejected.exitCode, outcome: rejected.outcome, code: rejected.error.code }, { exitCode: 1, outcome: 'error', code: 'paid_period_required' });
});

test('CI does not pass a valid result for a different request or job', async () => {
  const complete = job('api-hardened');
  for (const change of [{ kind: 'web' }, { target: 'https://other.example.test/' }, { id: job('api-authenticated').id }]) {
    const initial = { id: change.id ?? complete.id, state: 'reserved' };
    const client = { startScan: async () => initial, waitFor: async () => ({ outcome: 'finished', value: complete }) };
    const answer = await runCi({ client, runId: 'ci-result-binding', kind: change.kind ?? complete.kind,
      target: change.target ?? complete.target, minimumScore: 0 });
    assert.equal(answer.exitCode, 1);
    assert.equal(answer.error.code, 'response_contract_invalid');
    assert.equal(answer.job_id, initial.id);
  }
});

test('a report decision also accompanies an unfamiliar catalogue, without certifying that catalogue', async () => {
  for (const name of ['web-complete', 'email-sending', 'api-hardened']) {
    const source = changed(name, value => ({ ...value, catalogVersion: '1.99' }), { catalog: '1.99' });
    const grade = summary(name).assessment.grade;
    const valid = { version: 1, digest: source.result.digest, grade, total: 6,
      passed: 5, failed: 0, info: 0, not_applicable: 0, open: 1, open_checks: ['check-one'] };
    for (const assessment of [null, { ...valid, grade: null }, { ...valid, digest: '' }, { ...valid, passed: 6 }, valid]) {
      const current = { ...source, assessment }, snapshot = structuredClone(current);
      const ci = await runCi({ runId: 'earlier', kind: current.kind, target: current.target, minimumScore: 0,
        client: { startScan: async () => current, waitFor: async () => ({ outcome: 'finished', value: current }) } });
      assert.equal(ci.exitCode, 1);
      assert.equal(ci.gate.passed, false);
      assert.equal(ci.gate.reason, 'unknown_version');
      for (const locale of ['de', 'en']) {
        const reply = answerJob(current, locale);
        assert.equal(reply.measurement.supported_schema, false);
        assert.equal(reply.measurement.complete_for_gate, false);
        assert.match(reply.measurement.message[locale], /scan_status/u);
        assert.match(reply.measurement.message[locale], /aktualisieren|update/iu);
        assert.ok(reply.findings.every(row => !row.next_step && row.deduction === undefined));
        const phrase = locale === 'de' ? '1 Prüfpunkt ist offen.' : '1 check remains open.';
        if (assessment === valid) {
          assert.equal(reply.assessment.grade, grade);
          assert.equal(reply.assessment.version_supported, false);
          assert.equal(reply.assessment.open, 1);
          assert.equal(reply.assessment.open_notice, phrase);
          assert.deepEqual(reply.findings.filter(row => row.id === 'check-one'), [{ id: 'check-one', status: 'not_measured' }]);
          assert.deepEqual(reply.assessment.open_checks, ['check-one']);
          assert.deepEqual(ci.summary.assessment.open_checks, ['check-one']);
          assert.equal(ci.summary.assessment.grade, grade);
          assert.equal(ci.summary.assessment.open_notice[locale], phrase);
        } else {
          assert.equal(reply.assessment === null, true);
          assert.equal(ci.summary.assessment === null, true);
          if (assessment?.grade === null) {
            assert.deepEqual(reply.measurement.open_checks, ['check-one']);
            assert.deepEqual(ci.summary.measurement.open_checks, ['check-one']);
            assert.deepEqual(reply.findings.filter(row => row.id === 'check-one'), [{ id: 'check-one', status: 'not_measured' }]);
          }
        }
      }
      assert.equal(JSON.stringify(current) === JSON.stringify(snapshot), true);
    }
  }
});
