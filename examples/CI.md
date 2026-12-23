# Executable CI recipe

`wolf-agents-ci` uses the same authenticated REST client as MCP. It performs only
the explicitly configured platform scan and does not create a report. The
platform applies the same account rights, shared quota and operating limits.

These examples install the exact version `@wolf-agents/mcp@1.0.4` from npm. They
need a Wolf-Agents account and an API key created in the portal. For regular CI
runs choose a plan; without one, up to five scans a day are free; the steps are in the [English README](../README.md#getting-started) and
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

Set `WOLF_AGENTS_KIND` to `web`, `email` or `api`. Use an authorized public URL
for Web or API (HTTPS for API), or a domain name for e-mail. Do not include
credentials or sensitive query values. The prepared event contains the target.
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
name: Wolf platform check
on:
  workflow_dispatch:
  schedule:
    - cron: '30 2 * * *'
permissions: {}
jobs:
  scan:
    runs-on: ubuntu-24.04
    container: node:24.21.0-bookworm-slim
    timeout-minutes: 5
    steps:
      - name: Install pinned client
        run: npm install --prefix /tmp/wolf-client --ignore-scripts --save-exact @wolf-agents/mcp@1.0.4
      - name: Measure authorized target
        env:
          WOLF_AGENTS_API_ORIGIN: ${{ vars.WOLF_AGENTS_API_ORIGIN }}
          WOLF_AGENTS_API_KEY: ${{ secrets.WOLF_AGENTS_API_KEY }}
          WOLF_AGENTS_TARGET: ${{ vars.WOLF_AGENTS_TARGET }}
          WOLF_AGENTS_KIND: api
          WOLF_AGENTS_RUN_ID: github:${{ github.repository_id }}:${{ github.run_id }}:platform-check
          WOLF_AGENTS_MIN_SCORE: '80'
          WOLF_AGENTS_BUDGET_SECONDS: '120'
        run: /tmp/wolf-client/node_modules/.bin/wolf-agents-ci
```

`run_id` stays the same on a rerun; a new scheduled run receives a new ID.
`run_attempt` is deliberately excluded from the request identity, so a rerun
after a lost response resumes the same operation.
[GitHub variable semantics](https://docs.github.com/en/actions/reference/workflows-and-actions/variables).

## GitLab CI example

```yaml
wolf_platform_check:
  image: node:24.21.0-bookworm-slim
  timeout: 5 minutes
  rules:
    - if: '$CI_PIPELINE_SOURCE == "schedule"'
    - if: '$CI_PIPELINE_SOURCE == "web"'
  variables:
    WOLF_AGENTS_KIND: api
    WOLF_AGENTS_MIN_SCORE: '80'
    WOLF_AGENTS_BUDGET_SECONDS: '120'
  script:
    - npm install --prefix /tmp/wolf-client --ignore-scripts --save-exact @wolf-agents/mcp@1.0.4
    - export WOLF_AGENTS_RUN_ID="gitlab:${CI_SERVER_HOST}:${CI_PROJECT_ID}:${CI_PIPELINE_ID}:platform-check"
    - /tmp/wolf-client/node_modules/.bin/wolf-agents-ci
```

Set origin, target and key in protected project configuration, with the key
masked and protected. The pipeline ID persists across a retried job; a new
scheduled pipeline has a new ID. Do not use the changing job ID for replay.
[GitLab predefined variables](https://docs.gitlab.com/ci/variables/predefined_variables/).

## Identity, outcome and resume

The key is SHA-256 over a fixed JSON identity containing logical run ID,
operation, kind, normalized target and `{fresh}` selection. The
`request_prepared` event is emitted **before** the first POST. Reproduce it after
a restart with the same configuration. A different kind, target, freshness
selection or logical run ID creates a different operation; the commit hash alone
is insufficient. Explicitly persist the original run ID when resuming in a
different pipeline. Each invocation has a maximum 120-second total budget;
HTTP retries and polling share that deadline, with no unbounded retry loop.

| Exit | Meaning |
| --- | --- |
| `0` | Complete, integrity-checked measurement in a result version this client knows, a grade other than F, and the chosen thresholds passed. |
| `1` | Definitive API/configuration error, released or incomplete measurement, unknown or inconsistent result version, grade F, or failed threshold. |
| `2` | Open or uncertain result; retain key and known job ID, resume instead of spending with a new identity. |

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
{"exitCode":2,"outcome":"open","logical_run_id":"github:123:948:platform-check","operation":"scan","kind":"api","target":"https://own-domain.example/v1","selection":{"fresh":true},"request_key":"<computed>","job_id":"3bedee90-60c5-4648-84cc-7ecbcbe29b56","state":"reserved","error":{"code":"client_budget_exhausted","temporary":true,"uncertain":false}}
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

For an actual run, use the request key from its `request_prepared` event.
To resume, rerun the same logical ID and configuration, or use `scan_status` for
the known ID. The key can also be copied unchanged to MCP `scan_start`; there is
no protocol-specific key prefix. Honor `Retry-After`. A seven-day-old unresolved
scan may be outside normal retention: stop and investigate instead of issuing
an automatic replacement. Report requests, if separately desired and authorized,
use their own stable identity and the explicit tool `studio_report_redeem`.
