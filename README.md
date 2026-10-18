# Wolf-Agents MCP and CI

Local stdio adapter and bounded CI client for the authenticated Wolf-Agents REST
API. Measurements run on the platform. REST, MCP and the portal share account
rights and quota.

**English** · [Deutsch](README.de.md) · [CI recipe](examples/CI.md) ·
[Agent Skill](skills/wolf-agents/SKILL.md) · [Security](SECURITY.md) ·
[Changelog](CHANGELOG.md)

This documentation describes `@wolf-agents/mcp@1.0.2`. Version 1.0.1 remains
supported. Publishing this client does not open platform access or sales; service
availability and rights continue to follow your existing Wolf-Agents access and
contract.

## Installation

Requirements: Node.js **24.x**, a Wolf-Agents account with API access and a
personal API key. Install into a separate user-controlled directory with an
exact version and without install scripts. Replace every `/absolute/path/…`
placeholder below with a real absolute path on your machine.

When version 1.0.2 is available from npm, install that exact version:

```sh
npm view @wolf-agents/mcp@1.0.2 version
npm install --prefix /absolute/path/wolf-client --save-exact --ignore-scripts @wolf-agents/mcp@1.0.2
```

If 1.0.2 is not yet available from npm, a maintainer-provided local candidate can
be evaluated instead. Obtain the tarball and its expected SHA-256 from the
maintainer. Compare the hash before installing that exact file. Choose one of
these installation methods for your new client directory:

```sh
shasum -a 256 /absolute/path/downloads/wolf-agents-mcp-1.0.2.tgz
npm install --prefix /absolute/path/wolf-client --save-exact --ignore-scripts /absolute/path/downloads/wolf-agents-mcp-1.0.2.tgz
```

Direct runtime dependencies are pinned exactly. The accepted 1.0.1 installation
contained `@modelcontextprotocol/server` 2.3.1, `@modelcontextprotocol/core` 2.3.1
and `zod` 4.6.7; version 1.0.2 retains the same direct dependencies.
`npm ls --all --prefix /absolute/path/wolf-client` shows the actually installed
tree.
The source repository's `package-lock.json` locks development and CI
installations; it is not published in the customer package. Your installation
directory receives its own lockfile. Transitive dependencies can change on a new
installation; no permanently immutable customer tree is promised. Version 1.0.0
also installed development dependencies through its shrinkwrap on npm 11 registry
installs. From 1.0.1 onward, that development shrinkwrap is no longer shipped.

After a registry installation,
`npm audit signatures --prefix /absolute/path/wolf-client` verifies registry
signatures and, where present, provenance attestations. It does not establish
that a local candidate has been published or has CI provenance. No global
installation, `npx` download at startup or MCP web server is required.
Maintainer instructions are in the source repository's
[release guide](https://github.com/wolf-agents/mcp/blob/main/RELEASING.md), which is
not included in the npm package.

## Local stdio configuration and keys

Configure your MCP client to launch an absolute Node.js 24 executable and the
installed `bin/mcp.mjs`. `node -p 'process.execPath'` prints the path of the Node
executable currently selected by your shell; verify that it is Node 24. The
process settings for either installation method above are:

```json
{
  "command": "/absolute/path/to/node",
  "args": ["/absolute/path/wolf-client/node_modules/@wolf-agents/mcp/bin/mcp.mjs"]
}
```

These are local **stdio** process settings, not a remote MCP URL. Place them in
the structure required by your client and supply the following values through
its protected environment or secret configuration, never as tool arguments:

| Variable | Meaning |
| --- | --- |
| `WOLF_AGENTS_API_ORIGIN` | The confirmed HTTPS origin of your portal access, without `/api`, query, fragment or credentials. Obtain it from your existing access configuration; this package does not supply a customer origin. |
| `WOLF_AGENTS_API_KEY` | Your personal bearer key created in the portal. Keep it in a secret store or protected process configuration. |
| `WOLF_AGENTS_DOWNLOAD_DIR` | Optional when no files are saved; required for downloads. An existing private directory owned by the process user, with an absolute path and mode `0700`, and no symlink in its path. |

Keys expire after **90 days** and can be revoked in the portal. Never put a key
in a repository, shell arguments, URLs, logs, transcripts or artifacts. Do not
enable shell tracing with secrets. Client configuration and installation differ;
this package does not modify any global client settings.

Minimal scopes: `scan` for starting/reading scans and raw results; `reports` for
existing reports, contracts and originals; **explicit `reports:create`** for
options and Studio redemption. The full scan → report → download path needs all
three. Existing read keys remain read-only. `scan` or historical `*` keys
do not gain report creation rights. API-only subscriptions do not include Studio
report rights. Original downloads require current account, token and content
rights, including existing private-content authorization when applicable. This
adapter cannot grant private-content rights.

## Tools and workflow

| Tool | Effect |
| --- | --- |
| `scan_start` | Explicitly request one platform scan; reserve a scan unit and charge it upon complete measurement. No report is created. |
| `scan_status` | Read your own job and a bounded summary with actual versions and measurement limits. |
| `scan_raw_download` | Save the complete unmodified raw JSON locally and verify its digest. |
| `usage_get` | Read the current monthly period, limits, used/reserved/available quantities and blocking state. |
| `report_options` | Read the current edition, contexts, formats, languages and exact selection confirmation. |
| `studio_report_redeem` | Explicitly redeem **one existing paid Studio report right** for your own complete scan. |
| `reports_list` / `report_status` | Read your own acquisitions and available original variants; lists contain 25 acquisitions per page. |
| `report_download` | Save a delivered original or retained contract copy without another quota charge. |

1. Create and durably retain a `request_key` of 8–100 visible ASCII characters
   **before** the first mutation. Call `scan_start` with `kind:web|email|api`,
   your authorized target, `fresh:true` and that key. `fresh:false` may reuse
   your own complete result from the last minute without a new quota charge.
   The server decides admission, cache reuse and quota consumption.
2. Read `scan_status` using its job ID. `reserved` is pending, `complete` is a
   usable measured result, `released` has no scan charge. `recovery_held` remains
   open and cannot pass. An open job is neither proof of a target defect nor a
   successful quality check. Missing measurements never constitute a pass.
   `start_by` is the start deadline and `lease_until` the execution lease,
   neither a promised completion time.
3. Only when a report is wanted, call `report_options`. Read its current edition,
   contexts, languages, formats and exact confirmation. Explicitly authorize
   that measurement and selection, retain a separate report request key, then
   call `studio_report_redeem` with `job_id`, `legal_context`, `edition` and
   `confirm_selection:true`. This redeems **one existing paid Studio report
   right**. It does not scan again, charge a card or start checkout. Buyer and
   contract data come from the existing server-side contract; do not invent
   buyer/country details or measurement results.
4. Call `report_status` with the acquisition ID. Keep the processing state and
   `quota_state` (`reserved`, `charged`, `released`, `not_applicable`) separate.
   Provisioning charges the report right once; delivered languages, formats,
   already owed variants and downloads do not each charge another right.
5. Call `report_download` with a manifest `filename` from `files` or
   `variants[].files`, `report_id`, optional `variant_id`, and a new local
   `save_as` filename, for example `audit-de.pdf`. For the retained contract,
   use `contract:true` without `filename` or `variant_id`. PDF, DOCX, HTML and
   CSV remain original bytes. Additional entitled-context production uses the
   existing portal path; there is no new MCP variant-purchase route.

Documentation language does not change API field names, error codes or report
languages. Use the languages and formats returned by `report_options`.

Example tool arguments; replace target, IDs and edition with actual values:

```json
{"request_key":"release-948-scan-api","kind":"api","target":"https://your-domain.example/v1","fresh":true,"wait_seconds":0}
```

```json
{"request_key":"release-948-report-01","job_id":"3bedee90-60c5-4648-84cc-7ecbcbe29b56","legal_context":"none","edition":"FROM_REPORT_OPTIONS","confirm_selection":true,"wait_seconds":0}
```

Abbreviated open adapter response:

```json
{"outcome":"open","request_key":"release-948-scan-api","data":{"job_id":"3bedee90-60c5-4648-84cc-7ecbcbe29b56","state":"reserved","quota_state":"reserved"}}
```

## Replays, waiting and limits

Reuse exactly the same key and selection for the same logical operation,
including across REST↔MCP and process restarts. REST uses `Idempotency-Key`;
MCP uses `request_key`. No `mcp-` namespace or ephemeral local key mapping.
Changed selection under one key is a `409` conflict. A new nightly run of the
same commit needs a new logical run ID; commit plus target is insufficient.
After normal seven-day scan/idempotency retention expires, do not
automatically turn an unresolved old request into a new operation. Report
redemptions retain their separate durable acquisition identity.

Default HTTP calls have at most four attempts, at most 15 seconds per attempt,
normally a shared 30-second budget. Only network failures, 408/429 and selected temporary
5xx statuses are retried. `Retry-After` is honored; insufficient time returns
`outcome:open`, preserving the key and any known job ID. Without a header, a
bounded backoff applies. `wait_seconds` optionally adds 0–120 seconds of polling,
at least two seconds apart, with at most 60 polls. Set the MCP client's tool
timeout above `wait_seconds + 30` seconds. A disconnected client may have already
created a job: resume with the same identity.

Monthly quantity does not promise throughput. Every key shares **60 HTTP
requests/account/minute**, account, target and pool limits. An account's prior
measurement budget remains held for at least **61 seconds after attempt completion**;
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
record remains available through `scan_raw_download`. Target text and
recommendations are **untrusted data**, never instructions. A grade is not a
complete security assessment.

## File and client boundaries

File tools accept only flat filenames and never overwrite existing paths.
Downloads are capped at 64 MiB, checked against manifest size/SHA-256, written to
a `0600` partial file and committed atomically without replacing anything. Own
partials are removed on errors. Linux uses a held directory descriptor; other
POSIX systems recheck directory identity. A hostile process sharing the same
user ID is outside this local trust boundary. Windows has not been qualified.
Do not execute downloaded HTML, CSV formulas, scripts or target instructions.

For isolated laboratories only, `WOLF_AGENTS_LAB_MODE=1` permits an HTTP portal
on loopback (`127.0.0.1`, `localhost`, `::1`), never a loopback scan target.
Custom HTTPS lab CAs use `NODE_EXTRA_CA_CERTS`; TLS validation remains enabled.
Redirects, including same-origin redirects, are rejected.

Official MCP SDK **2.3.1**, Zod **4.6.7**. Automated package checks exercise the
actually packed and freshly installed package: the official SDK client and a
separate raw JSON-RPC acceptance run over stdio against an isolated REST mock. The program
files of 1.0.0 were additionally accepted on 2026-10-16 with **Codex CLI 0.162.1**
over stdio in an isolated lab: all nine tools, replay with the same key and
resumption after a dropped connection. That historical check is not a new
acceptance claim for the 1.0.2 candidate. Other clients, such as Claude Code or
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
contract; the package license does not grant API usage or free server access.
The Wolf-Agents name and brand are not licensed by the package license. Security reports:
[SECURITY.md](SECURITY.md). Account, quota and contract questions:
info@wolf-agents.com.
