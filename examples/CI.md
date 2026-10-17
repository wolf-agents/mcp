# Ausführbares CI-Rezept / executable CI recipe

`wolf-agents-ci` benutzt denselben REST-Client wie MCP. Es führt ausschließlich
einen ausdrücklich konfigurierten Scan aus und erstellt keinen Report.
Die Beispiele installieren die exakte Registry-Fassung `@wolf-agents/mcp@1.0.1`;
alternativ eine bereitgestellte Paketdatei mit geprüftem SHA-256 verwenden.
Diese Beispiele sind Dokumentation; sie aktivieren keinen Workflow.

Provide `WOLF_AGENTS_API_ORIGIN` through protected configuration and
`WOLF_AGENTS_API_KEY` as a masked/protected secret with **scan only**. Never put
the key in the repository, argv, URLs or a saved response. Targets must be owned
or explicitly authorized public destinations. Untrusted pull requests must not
receive the secret. Configure the project's desired `WOLF_AGENTS_MIN_SCORE`
(default 80); scores are meaningful only within the same kind/model/catalog.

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
        run: npm install --prefix /tmp/wolf-client --ignore-scripts --save-exact @wolf-agents/mcp@1.0.1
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

`run_id` bleibt bei einem Rerun gleich; ein neuer geplanter Lauf erhält eine neue
ID. `run_attempt` wird absichtlich nicht in die Auftragsidentität aufgenommen.
So bleibt ein Rerun nach Antwortverlust dieselbe Bestellung.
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
    - npm install --prefix /tmp/wolf-client --ignore-scripts --save-exact @wolf-agents/mcp@1.0.1
    - export WOLF_AGENTS_RUN_ID="gitlab:${CI_SERVER_HOST}:${CI_PROJECT_ID}:${CI_PIPELINE_ID}:platform-check"
    - /tmp/wolf-client/node_modules/.bin/wolf-agents-ci
```

Set origin, target and key in protected project configuration, with the key
masked and protected. The pipeline ID persists across a retried job; a new
scheduled pipeline has a new ID. Do not use the changing job ID for replay.
[GitLab predefined variables](https://docs.gitlab.com/ci/variables/predefined_variables/).

## Identität, Ergebnis und Fortsetzung / identity, outcome and resume

The key is SHA-256 over a fixed JSON identity containing logical run ID,
operation, kind, normalized target and `{fresh}` selection. The
`request_prepared` event is emitted **before** the first POST. Reproduce it after
a restart with the same configuration. A different kind, target, freshness
selection or logical run ID creates a different operation; the commit hash alone
is insufficient. Explicitly persist the original run ID when resuming in a
different pipeline. Each invocation has a maximum 120-second total budget;
HTTP retries and polling share that deadline, with no unbounded retry loop.

| Exit | Meaning / Bedeutung |
| --- | --- |
| `0` | Complete, integrity-checked, supported measurement and the chosen score threshold passed. |
| `1` | Definitive API/configuration error, released/incomplete/unsupported measurement or failed score threshold. |
| `2` | Open or uncertain result; retain key and known job ID, resume instead of spending with a new identity. |

Do not add `|| true`, `allow_failure:true` or a pipeline that hides the exit code.
Both exits 1 and 2 must remain non-passing quality checks. A high score without
the required measurements does not pass. Keep the compact JSON result for
continuation; it contains no bearer key and no full target-derived raw record.

Example after budget exhaustion:

```json
{"exitCode":2,"outcome":"open","logical_run_id":"github:123:948:platform-check","operation":"scan","kind":"api","target":"https://own-domain.example/v1","selection":{"fresh":true},"request_key":"a64-character-sha256-from-the-prepared-event","job_id":"3bedee90-60c5-4648-84cc-7ecbcbe29b56","state":"reserved"}
```

To resume, rerun the same logical ID and configuration, or use `scan_status` for
the known ID. The key can also be copied unchanged to MCP `scan_start`; there is
no protocol-specific key prefix. Honor `Retry-After`. A seven-day-old unresolved
scan may be outside normal retention: stop and investigate instead of issuing
an automatic replacement. Report requests, if separately desired and authorized,
use their own stable identity and the explicit Studio tool.
