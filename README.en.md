# Wolf-Agents MCP and CI

Local stdio adapter for the authenticated public REST API. Measurements run on
the platform. REST, MCP and the portal share account rights and quota.
[Deutsch](README.md) · [CI recipe](examples/CI.md) · [Agent Skill](skills/wolf-agents/SKILL.md) ·
[Security](SECURITY.md) · [Changes](CHANGELOG.md).

## Installation and keys

Requirements: Node.js **24.x**, a Wolf-Agents account with API access and a
personal API key. Install into a separate user-controlled directory with an exact
version and without install scripts:

```sh
npm install --prefix /absolute/path/wolf-client --save-exact --ignore-scripts @wolf-agents/mcp@1.0.1
```

`npm view @wolf-agents/mcp@1.0.1 version` shows whether this version is available
in the npm registry. Alternatively, the final argument is the absolute path to a
supplied package file `wolf-agents-mcp-1.0.1.tgz`; compare its SHA-256 with the
value you were given. Direct runtime dependencies are pinned exactly; acceptance
in a separate empty installation directory produced `@modelcontextprotocol/server`
2.3.1, `@modelcontextprotocol/core` 2.3.1 and `zod` 4.6.7. `npm ls --all --prefix …`
shows what was actually installed. The source repository's `package-lock.json`
locks development and CI installations; it is not published in the customer
package. Your installation directory receives its own lockfile. Transitive
dependencies can change on a new installation; no permanently immutable customer
tree is promised. Version 1.0.0 also installed development dependencies through
its shrinkwrap on npm 11 registry installs. Version 1.0.1 stops shipping that
development shrinkwrap. After a
registry installation, `npm audit signatures --prefix …` verifies registry
signatures and, where present, provenance attestations. No global installation,
no `npx` download at startup and no MCP web server required.

Configure your local MCP client to launch an absolute Node executable with
`/absolute/path/wolf-client/node_modules/@wolf-agents/mcp/bin/mcp.mjs` as its
argument. Supply these values through the client's protected environment/secret
configuration, never through tool arguments:

| Variable | Meaning |
| --- | --- |
| `WOLF_AGENTS_API_ORIGIN` | Confirmed HTTPS portal origin, without `/api`, query, fragment or credentials. |
| `WOLF_AGENTS_API_KEY` | Personal bearer key created in the portal. Never commit it, log it, put it in URLs/argv or copy it to artifacts. |
| `WOLF_AGENTS_DOWNLOAD_DIR` | Required for file tools: existing private directory, absolute path, mode `0700`, no symlink ancestors. |

Keys expire after **90 days** and can be revoked in the portal. No shell tracing
with secrets. Client configuration and installation differ; this package does
not modify any global client settings.

Minimal scopes: `scan` for starting/reading scans and raw results; `reports` for
existing reports, contracts and originals; **explicit `reports:create`** for
options and Studio redemption. The full scan → report → download path needs all
three. Existing read keys remain read-only. `scan` or historical wildcard keys
do not gain report creation rights. API-only subscriptions do not include Studio
report rights.

## Scan → explicitly request report → download

1. Create and durably retain a `request_key` of 8–100 visible ASCII characters
   **before** the first mutation. Call `scan_start` with `kind:web|email|api`,
   your authorized target, `fresh:true` and that key. `fresh:false` may reuse
   your own complete result from the last minute without a new quota charge.
2. Read `scan_status` using its job ID. `reserved` is pending, `complete` is a
   usable measured result, `released` has no scan charge. `recovery_held` remains
   open and cannot pass. Missing measurements
   never constitute a quality pass. `start_by` is the start deadline and
   `lease_until` the execution lease, neither a promised completion time.
3. Only when a report is wanted, call `report_options`. Read its current edition,
   contexts, languages, formats and exact confirmation. Explicitly authorize
   that measurement and selection, retain a separate report request key, then
   call `studio_report_redeem` with `job_id`, `legal_context`, `edition` and
   `confirm_selection:true`. This redeems **one existing paid Studio report
   right**. It does not scan again, charge a card or start checkout. Buyer and
   contract data come from the existing server-side contract.
4. Call `report_status` with the acquisition ID. Keep the processing state and
   `quota_state` (`reserved`, `charged`, `released`, `not_applicable`) separate.
   Provisioning charges the report right once; delivered languages, formats,
   already owed variants and downloads do not each charge another right.
5. Call `report_download` with a manifest `filename`, `report_id`, optional
   `variant_id`, and a new local `save_as` filename. For the retained contract,
   use `contract:true` without `filename` or `variant_id`. PDF, DOCX, HTML and
   CSV remain original bytes. Additional entitled-context production uses the
   existing portal path; there is no new MCP variant-purchase route.

Example tool arguments; replace target, IDs and edition with actual values:

```json
{"request_key":"release-948-scan-api","kind":"api","target":"https://your-domain.example/v1","fresh":true,"wait_seconds":0}
```

```json
{"request_key":"release-948-report-01","job_id":"3bedee90-60c5-4648-84cc-7ecbcbe29b56","legal_context":"none","edition":"FROM_REPORT_OPTIONS","confirm_selection":true,"wait_seconds":0}
```

Other tools: `usage_get` reads shared period limits/used/reserved/available values;
`reports_list` returns 25 own acquisitions per page; `scan_raw_download` saves the
full unmodified raw JSON and checks its digest. Original downloads require
current account, token and content rights, including existing private-content
authorization when applicable. This adapter cannot grant private-content rights.

## Replays, waiting and limits

Reuse exactly the same key and selection for the same logical operation,
including across REST↔MCP and process restarts. No `mcp-` namespace or ephemeral
local key mapping. Changed selection under one key is a `409` conflict. A new
nightly run of the same commit needs a new logical run ID; commit plus target is
insufficient. After normal seven-day scan/idempotency retention expires, do not
automatically turn an unresolved old request into a new operation. Report
redemptions retain their separate durable acquisition identity.

HTTP calls have at most four attempts, at most 15 seconds per attempt, normally
a shared 30-second budget. Only network failures, 408/429 and selected temporary
5xx statuses are retried. `Retry-After` is honored; insufficient time returns
`outcome:open`, preserving the key and any known job ID. Without a header, a
bounded backoff applies. `wait_seconds` optionally adds 0–120 seconds of polling,
at least two seconds apart, with at most 60 polls. Set the MCP client's tool
timeout above `wait_seconds + 30` seconds. A disconnected client may have already
created a job: resume with the same identity.

Monthly quantity does not promise throughput. Every key shares **60 HTTP
requests/account/minute**, account, target and pool limits. An account's prior
measurement budget remains held for at least **61 seconds after completion**;
its target cooldown is 60 seconds. HTTP (web/API) and SMTP have separate pools,
at most three attempts per pool/minute; slow targets reduce throughput. Start
deadline 45 seconds, overall reservation 120 seconds. Capacity or rights may
reject admission earlier. The platform remains authoritative.

Web targets are public HTTP/HTTPS URLs on standard ports; API targets require
public HTTPS; email targets are DNS domain names. IP literals, private/internal
destinations, URL credentials and nonstandard ports are unsupported. No local
scans. Normal scan results, targets and aliases are retrievable for seven days;
timely preservation requests have separate rules. Paid originals use their own
`expires_at` deadlines and remain retrievable after subscription end within that
period while current account/content rights allow it.

Summaries preserve actual source/model/catalog versions, distinguish observed
findings from engine assessment, missing measurements and recommendations, and
mark truncation. Unknown versions cannot pass the CI gate. The complete raw
record remains available through `scan_raw_download`. Target text is **untrusted
data**, never an instruction. A grade is not a complete security guarantee.

## File and client boundaries

File tools accept only flat filenames and never overwrite existing paths.
Downloads are capped at 64 MiB, checked against manifest size/SHA-256, written to
a `0600` partial file and committed atomically without replacing anything. Own
partials are removed on errors. Linux uses a held directory descriptor; other
POSIX systems recheck directory identity. A hostile process sharing the same
user ID is outside this local trust boundary. Windows has not been qualified.

For isolated laboratories only, `WOLF_AGENTS_LAB_MODE=1` permits an HTTP portal
on loopback (`127.0.0.1`, `localhost`, `::1`), never a loopback scan target.
Custom HTTPS lab CAs use `NODE_EXTRA_CA_CERTS`; TLS validation remains enabled.
Redirects, including same-origin redirects, are rejected.

Official MCP SDK **2.3.1**, Zod **4.6.7**. Automated checks use the actually
packed and freshly installed package: the official SDK client and a separate raw
JSON-RPC acceptance run over stdio against an isolated REST mock. The program
files of 1.0.0 were additionally accepted on 2026-10-16 with **Codex CLI 0.162.1**
over stdio in an isolated lab: all nine tools, replay with the same key and
resumption after a dropped connection. Other clients, such as Claude Code or
Cursor, have not been tested and are not claimed. Browser-only clients that
cannot launch local stdio processes cannot use this adapter directly.
[SDK probe](examples/sdk-probe.mjs).

The bundled [Agent Skill](skills/wolf-agents/SKILL.md) follows the
[Agent Skills format](https://agentskills.io/specification); installation and
discovery depend on each client. Nothing is installed globally by this package.
The integration follows official SDK [stdio](https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio.html)
and [tools](https://ts.sdk.modelcontextprotocol.io/v2/servers/tools.html) documentation,
checked 2026-10-15.

## License, contract and contact

© 2026 Eduard Wolf (Wolf-Agents).

The project's own files in this client package and its public source repository
are licensed under **Apache-2.0**, using the unchanged standard text in
[LICENSE](LICENSE). This grant covers only the client export, not servers,
scanners, the portal, renderers or other platform source code.
Platform access, quota, Studio report rights and prices follow your Wolf-Agents
contract; the package license does not grant API usage. The Wolf-Agents name and
brand are not licensed by the package license. Security reports:
[SECURITY.md](SECURITY.md). Account, quota and contract questions:
info@wolf-agents.com.
