import test from 'node:test';
import assert from 'node:assert/strict';
import { answerJob, summarizeJob } from '../src/summary.mjs';

test('a late complete job has its own trusted explanation in both languages and keeps the released quota', () => {
  const job = { state: 'complete', kind: 'email', quota_state: 'released', delivered_late: true,
    delivery_notice: { de: 'untrusted', en: 'untrusted' } };
  assert.equal(answerJob(job, 'de').delivery_notice, 'Dieses Ergebnis wurde nachgeliefert und zählt nicht zum Verbrauch.');
  assert.equal(answerJob(job, 'en').delivery_notice, 'This result was delivered late without using your allowance.');
  for (const summary of [answerJob(job), summarizeJob(job)]) {
    assert.equal(summary.delivered_late, true);
    assert.equal(summary.quota_state, 'released');
    assert.equal(summary.measurement.complete_for_gate, false);
  }
  for (const other of [{ state: 'released' }, { quota_state: 'charged' }, { delivered_late: 'true' }, { delivered_late: undefined }]) {
    const ordinary = answerJob({ ...job, ...other });
    assert.equal(ordinary.delivery_notice, undefined);
    assert.notEqual(ordinary.delivered_late, true);
  }
});
