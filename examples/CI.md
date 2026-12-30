# Executable CI recipe

`wolf-agents-ci` uses the same authenticated REST client as MCP. It performs only
the explicitly configured platform scan and does not create a report. The
platform applies the same account rights, shared quota and operating limits.

Check `node --version` before using npm. Use stable Node.js 24 (at least
24.24.0) or 26 (at least 26.15.1). An unsupported runtime stops the client
with `unsupported_node` and exit code 1 before it reads the target or key.

These examples install the exact version `@wolf-agents/mcp@1.1.0` from npm. They
need a Wolf-Agents account and an API key created in the portal. For regular CI
runs choose a plan. If enabled for your account, the default allowance
without a plan is up to five free checks a day. See the [English README](../README.md#getting-started) and
the [German README](../README.de.md#erste-schritte). These examples are
documentation; they do not activate a workflow by themselves.

Set `WOLF_AGENTS_API_ORIGIN` to `https://app.wolf-agents.com` through protected
configuration and provide `WOLF_AGENTS_API_KEY` as a masked/protected secret
with **scan only**. Never put
the key in the repository, argv, URLs or a saved response. Targets must be owned
or explicitly authorized public destinations. Untrusted pull requests must not
receive the secret. A new measurement reserves one scan and charges it on
usable completion, even if the score falls below your threshold. A release,
a replay or a cache hit adds no charge. The default `WOLF_AGENTS_FRESH=true`
requests a new measurement. Set it to `false` to allow reuse of your account's
complete result from the last minute.

The prepared event and final CI record omit URL query strings, fragments and
credentials, including in addresses quoted by a finding or an error. The
request and its identity still include the full accepted target. Resume with
the original protected input. Do not log the return value of `ciIdentity` or
the raw API result. Keep secrets out of paths and logical run IDs.

Protect the target in your CI system too. A runner can print a step's inputs
before the client starts. In GitHub Actions store `WOLF_AGENTS_TARGET` and
`WOLF_AGENTS_API_KEY` as secrets. In GitLab use masked, protected variables
for both. Leave shell tracing and debug logging off.

Set `WOLF_AGENTS_KIND` to `web`, `email` or `api`. Use an authorized public URL
for Web or API (HTTPS for API), or a domain name for e-mail. Do not include
credentials or sensitive query values. The domain and path remain visible.
Configure `WOLF_AGENTS_MIN_SCORE` as a number from 0 to 1000 or omit it for
the default of 80. An empty value is invalid. Scores
are the engine's points, not percentages, and meaningful only within the same
kind/model/catalog. E-mail results use a longer scale than the default assumes:
read `summary.assessment.max_score` from a first run (142 in e-mail catalog
1.10) and choose the threshold on that scale. A domain that declares it sends no
mail is scored on a short scale of its own (at most 30 points in catalog 1.10)
and cannot reach the default threshold.

Grade F always fails, whatever the score. A website without HTTPS or with an
expired certificate gets F even when its headers earn 100 points, so the score
alone would pass. To require a better grade, set the optional
`WOLF_AGENTS_MIN_GRADE` to one of `E`, `D`, `C`, `C+`, `B-`, `B`, `B+`, `A-`, `A`
or `A+` (lowest first; no scanner uses all of them). It applies in addition to
the score threshold. An empty or unknown value is invalid. Without it, only the
rule for F applies.

## GitHub Actions example

```yaml
name: Wolf-Agents platform check
on:
  workflow_dispatch:
  schedule:
    - cron: '30 2 * * *'
permissions: {}
jobs:
  scan:
    runs-on: ubuntu-24.04
    container: node:24.24.0-bookworm-slim
    timeout-minutes: 5
    steps:
      - name: Install pinned client
        run: npm install --prefix /tmp/wolf-client --ignore-scripts --save-exact @wolf-agents/mcp@1.1.0
      - name: Measure authorized target
        env:
          WOLF_AGENTS_API_ORIGIN: ${{ vars.WOLF_AGENTS_API_ORIGIN }}
          WOLF_AGENTS_API_KEY: ${{ secrets.WOLF_AGENTS_API_KEY }}
          WOLF_AGENTS_TARGET: ${{ secrets.WOLF_AGENTS_TARGET }}
          WOLF_AGENTS_KIND: api
          WOLF_AGENTS_RUN_ID: github:${{ github.repository_id }}:${{ github.run_id }}:platform-check
          WOLF_AGENTS_MIN_SCORE: '80'
          WOLF_AGENTS_BUDGET_SECONDS: '120'
        run: /tmp/wolf-client/node_modules/.bin/wolf-agents-ci
```

`run_id` stays the same on a rerun. A new scheduled run receives a new ID.
`run_attempt` is deliberately excluded from the request identity. Save the
continuation described below before retrying an open run.
[GitHub variable semantics](https://docs.github.com/en/actions/reference/workflows-and-actions/variables).

## GitLab CI example

```yaml
wolf_agents_platform_check:
  image: node:24.24.0-bookworm-slim
  timeout: 5 minutes
  rules:
    - if: '$CI_PIPELINE_SOURCE == "schedule"'
    - if: '$CI_PIPELINE_SOURCE == "web"'
  variables:
    WOLF_AGENTS_KIND: api
    WOLF_AGENTS_MIN_SCORE: '80'
    WOLF_AGENTS_BUDGET_SECONDS: '120'
  script:
    - npm install --prefix /tmp/wolf-client --ignore-scripts --save-exact @wolf-agents/mcp@1.1.0
    - export WOLF_AGENTS_RUN_ID="gitlab:${CI_SERVER_HOST}:${CI_PROJECT_ID}:${CI_PIPELINE_ID}:platform-check"
    - /tmp/wolf-client/node_modules/.bin/wolf-agents-ci
```

Set the origin in protected project configuration. The pipeline ID persists across a retried job; a new
scheduled pipeline has a new ID. Do not use the changing job ID for replay.
[GitLab predefined variables](https://docs.gitlab.com/ci/variables/predefined_variables/).

## Identity, outcome and resume

The key is SHA-256 over a fixed JSON identity containing logical run ID,
operation, kind, normalized target and `{fresh}` selection. The commit alone
cannot identify an operation. Changing any input can create a second charge.

The default budget for HTTP calls and waiting is 120 seconds per invocation.
Set `WOLF_AGENTS_BUDGET_SECONDS` to a whole number from 1 to 3900. A longer
wait occupies the runner and can cost more. The examples above allow five
minutes for the entire job. Increase that timeout as well if you wait longer.
The portal's start deadline is at most one hour after acceptance. A check
that never starts uses no allowance.

1. Keep the original `WOLF_AGENTS_RUN_ID`, kind, target and freshness setting
   in protected configuration, even across pipelines. Save `continuation` from
   the `request_prepared` line emitted before the first request. Replace it
   with the final line's `continuation` as soon as possible. The examples above
   print both lines. They do not persist state across runners.
2. On exit 2, read `message.de` or `message.en` when available. `queue_position`
   gives the place. Only show `estimated_wait_minutes` as an approximate wait.
   If missing, show only the place. Wait at least `poll_after_seconds` or the
   longer `error.retry_after_seconds` before resuming.
3. Pass just the saved `continuation` object as JSON in `WOLF_AGENTS_RESUME`
   with the original inputs. A known `job_id` allows GET only, even after a
   failed read. Without an ID the client can repeat the original POST with the
   same key. If the first response was lost, a later refusal cannot settle it.
   The client refuses mismatched or invalid checkpoints. It stops before the
   normal seven-day replay window expires when there is no ID. Investigate
   instead of removing the checkpoint and starting again.

`free_checks_busy` means that free places are occupied. Free checks can take
up to 10 of 20 places, paid checks all 20. A confirmed refusal has no job ID
and uses no allowance. It may still return exit 2 so you can retry later.

For example, keep the last complete JSON line for this one run in a protected
file named `scan-state.json`. With the original environment restored and
shell tracing off, run the following in the same shell as the next CI call.
Stop if the file is missing or damaged. Never reuse another run's file.

```sh
set -e
WOLF_AGENTS_RESUME="$(node --input-type=module <<'JS'
import { readFileSync } from 'node:fs';
const saved = JSON.parse(readFileSync('scan-state.json', 'utf8'));
if (!saved.continuation || (saved.event !== 'request_prepared' && saved.exitCode !== 2)) {
  throw new Error('Expected a prepared or open scan');
}
process.stdout.write(JSON.stringify(saved.continuation));
JS
)"
export WOLF_AGENTS_RESUME
```

| Exit | Meaning |
| --- | --- |
| `0` | Complete, integrity-checked measurement in a result version this client knows, a grade other than F, and the chosen thresholds passed. |
| `1` | Definitive API/configuration error, released or incomplete measurement, unknown or inconsistent result version, grade F, or failed threshold. |
| `2` | Open or uncertain result; retain key and known job ID, resume instead of spending with a new identity. |

Finding titles and short recommendations in `summary` are in German.
`wolf-agents-ci` has no language option. For English, set `"locale": "en"`
on the MCP tool `scan_status` for the same scan, or on `scan_start` for a
new scan. If a recommendation from the current catalogue exceeds 240
characters, use `scan_raw_download` to read the full text, even for a
free scan.

After a finished scan, `gate.reason` names the outcome:

| `gate.reason` | Meaning |
| --- | --- |
| `threshold_met` | Exit 0. |
| `grade_f` | The measurement is complete and the grade is F. `gate.message` says so in German and English and names the reason if the platform limited the grade, for example an expired certificate; `gate.cause` is then its code, such as `certificate_expired`. |
| `below_minimum_grade` | The measurement is complete; the grade is below `WOLF_AGENTS_MIN_GRADE`. `gate.message` names both grades. |
| `below_threshold` | The measurement is complete; the score is below `WOLF_AGENTS_MIN_SCORE`. |
| `measurement_incomplete_or_unsupported` | A probe produced no observation (see `summary.measurement.missing_measurements`), the job was released, or the result's version information is inconsistent. A measurement the platform judges unreliable ends as a released job with `error_code:scan_incomplete` and no scan charge; `summary.limitation` names what is missing. |
| `unknown_version` | The platform delivered a result version this client version does not know. The summary relays the platform's score and grade with `version_supported:false`, but the gate cannot judge completeness. Update the pinned client version; repeating the scan does not help. |

`summary.measurement.not_evaluated` lists checks the engine observed but could
not assess, for example API error handling behind authentication or DANE in an
unsigned zone. They are disclosed and do not fail the gate.

Do not add `|| true`, `allow_failure:true` or a pipeline that hides the exit code.
Both exits 1 and 2 must remain non-passing quality checks. A high score without
the required measurements does not pass. Keep the compact JSON result for
continuation; it contains no bearer key and no full target-derived raw record.

Check `error.code` on a refusal or open result. `paid_period_required` can
mean a missing or blocked period, `subscription_ended` an ended subscription
and `scan_quota_exhausted` an exhausted allowance. Check the account before
retrying. `client_timeout` identifies a timed-out HTTP attempt.
`client_budget_exhausted` indicates no time left to continue. If `error.uncertain`
is true, the POST may have been accepted even when a later attempt failed.
For a released job, check `summary.error_code` for the server's reason and
`summary.cause` for the cause and next step in German and English.

An abbreviated result after budget exhaustion looks like this.

```json
{"exitCode":2,"outcome":"open","logical_run_id":"github:123:948:platform-check","operation":"scan","kind":"api","target":"https://own-domain.example/v1","selection":{"fresh":true},"request_key":"<computed>","job_id":"3bedee90-60c5-4648-84cc-7ecbcbe29b56","state":"reserved","error":{"code":"client_budget_exhausted","temporary":true,"uncertain":false},"queue_state":"waiting","queue_position":7,"estimated_wait_minutes":4,"poll_after_seconds":15,"continuation":{"request_key":"<computed>","first_attempt_ms":1798333200000,"job_id":"3bedee90-60c5-4648-84cc-7ecbcbe29b56","uncertain":false}}
```

The example uses a placeholder for the request key. To reproduce it locally
from the same run ID and selection, run this in the installation directory.
It makes no network request and uses no API key.

```sh
cd /absolute/path/wolf-client
node --input-type=module <<'JS'
import { ciIdentity } from '@wolf-agents/mcp/ci';
const runId = 'github:123:948:platform-check';
console.log(ciIdentity({ runId, kind: 'api', target: 'https://own-domain.example/v1', fresh: true }).request_key);
JS
```

For an actual run, use the saved continuation as described above. An assistant
can also use `scan_status` with the known ID. Only if the ID is unknown and
the replay window is still open, MCP `scan_start` can reuse the original
request key and exact selection. Honor `Retry-After`. Report requests, if separately desired and authorized,
use their own stable identity and the explicit tool `studio_report_redeem`.
