# Changelog

## 1.1.0

One command now connects your program, see "Quick setup" in the README.
Existing connections keep working with a supported Node.js version. No tool
was renamed or removed. The answer of
`scan_start` and `scan_status` now holds every finding.

- Reads Web 1.15, email 1.12 and API 1.7 and the supported earlier catalogues.
  Update older clients before switching catalogues. Unknown versions never
  pass CI. The reply explains how to reopen the same job without a new scan.

- New: `cd ~ && npx -y @wolf-agents/mcp@latest setup --program claude-code --key-from-clipboard`
  (Windows PowerShell:
  `cd ~; npx.cmd -y @wolf-agents/mcp@latest setup --program claude-code --key-from-clipboard`)
  connects Claude Code. Omit `--program claude-code` to choose from a list
  that also includes Claude Desktop, ChatGPT / Codex, Google Antigravity,
  VS Code and Cursor / Grok Build.
  Claude Desktop on Windows has to be connected by hand. The command waits for the
  API key in the clipboard, up to 10 minutes in your own terminal and up to 100
  seconds when an assistant runs it. It names the file, checks the key with free
  requests and changes only the entry `wolf-agents`. It tries to clear the clipboard
  if it still holds that key. Clear any clipboard history separately. An
  assistant can run it without a key in the chat. Projects of Claude Code with an
  entry `wolf-agents` of their own keep it.
- A connection that works stays until the new key is confirmed. Setup first
  asks the platform whether the key may run checks. A key without
  this permission needs your yes in your own terminal. A key that was in the clipboard
  before setup started never replaces another one without asking. An entry
  `wolf-agents` that starts something else is not changed.
- `--program other` is for every other program. It puts the package on your
  computer and shows the finished entry. It changes no settings, does not read the
  clipboard and does not ask for the key.
- In your own terminal, setup can ask for the key at a hidden prompt if you
  omit `--key-from-clipboard` or the clipboard is unavailable. In a recognized assistant
  terminal, setup never asks you to type a key. Run the command in your own
  terminal if the assistant cannot use the clipboard. Setup takes only API keys that contain
  `wolfagents_` after the number at the start, so that no key of another
  application is taken for one.
- `scan_start` and `scan_status` name the findings of every area. A Web check
  used to list only its headers, now also certificate and TLS, single findings
  on CSP and HSTS, cookies, redirects, embedded files (SRI), DNSSEC, CAA,
  Cache-Control and security.txt. An e-mail check used to stop after 12 of 21
  checks. The headers still come first, in their order.
- A passed check in this answer is an ID and a status. All others carry the
  measured `value`, points (`score` and `max_score`, or `deduction`) and
  `next_step` where the platform states one. `not_measured` is a gap and never
  counts as passed. `findings_total` and `summary_truncated` cover all areas;
  only an unusually large result is shortened.
- `next_step` replaces `recommendations`, which named three findings at most.
- In 1.0.4, `scan_start` and `scan_status` returned titles in German.
  In 1.1.0, both tools default to English (`en`). Set `locale: de` to keep
  German titles. Next steps use the same language where available.
- `scan_start` now says that `dkim_selectors` takes names only. The platform
  refuses a whole header line with `invalid_dkim_selectors`.
- Values from the checked target are shortened and lose control characters,
  query strings, credentials and mailbox names. Cookies appear by name only.
- `wolf-agents-ci` and `runCi` keep their summary, including `recommendations`.
- Setup keeps a copy of this package in `~/.wolf-agents/mcp/1.1.0` and starts
  that one, because the cache of `npx` can be emptied at any time. Run setup
  once for each program to switch to a later version.
- The API key is in plain text in the settings of your program. Setup lets only
  your user account read the file. It refuses linked settings and, on Windows,
  a file that anybody besides you, the system and administrators could read.
- Setup names the setting that helps behind a company proxy or with company
  certificates, and enters it for your program as well.
- CI and MCP scan summaries omit URL credentials, queries and fragments,
  even on redirects and errors. The check and its identity still use the full
  accepted address, so an unfinished run can be resumed. If a program of yours
  reads `target` from the output, expect it without the query. The Actions
  example now reads the target from a secret as well.
- Use a stable Node.js 24 from 24.24.0 or 26 from 26.15.1. Earlier Node.js 26
  versions have a critical JSON vulnerability (CVE-2026-143945). Check
  `node --version` before npm or npx. Setup, MCP and CI refuse an unsupported
  runtime before reading customer data. Check the Node path in existing
  entries when switching to this release.
- The Agent Skill is shorter and describes how to close findings in your own
  project: measure, propose, change after your yes, measure again.

## 1.0.4

Use this version with the current platform. 1.0.3 reports the current catalogs
as unknown versions, so its CI gate cannot pass.

- Grade F never passes the CI gate, whatever the score. Until now a website with
  an expired certificate got F and still passed a score threshold of 80. The new
  `gate.reason` is `grade_f`; `gate.message` says so in German and English and
  names the cause if the platform limited the grade. `assessment.grade_cause`
  carries the same cause.
- Optional `WOLF_AGENTS_MIN_GRADE` (`minimumGrade` in `runCi`) requires a minimum
  grade in addition to the score. A lower grade fails with `below_minimum_grade`.
  Without this setting only the rule for grade F is new.
- `cause` in the job summary names why a released check has no usable result
  and what to do next, in German and English. `error_code` is unchanged. The
  sentences come from the platform and may change; use `cause.code` in programs.
  They usually do not repeat the checked address; the summary has it as
  `target`. If another host refused the check behind a redirect, they name both
  addresses.
- A check that is missing only a part of the measurement now delivers its
  findings: `released`, free of charge, with `limitation` naming the reason and
  what is missing. It has no score or grade and never passes the CI gate.
  `scan_raw_download` saves it too.
- A web check of an address that returns a server error (HTTP 500 to 599) has
  no grade and is free of charge; `cause` is `website_error`. A page such as
  "not found" (404) keeps its grade, and `limitation` says that the error page
  was graded.
- Read Web catalog 1.11. 1.0.3 reports it as an unknown version.
- An `http://` address that gave no usable answer is named in
  `measurement.not_evaluated`. The checks about it stay open, as on the result
  page and in the report.
- `studio_report_redeem` can answer `measurement_refused`: the target refused
  the check, or only an error answered at the API address, so there is no
  report for this measurement.
- White label: `presentation.mode:"default"` no longer needs `delivery`. The
  owner confirms name, logo, recipient and access countries once per template in
  the portal under White Label, and `report_options` shows it as
  `presentation.default.confirmed`. Without that confirmation, or with other
  countries, `studio_report_redeem` answers `presentation_confirmation_required`
  and consumes nothing.
- `report_presentation_prepare`: `website` needs no protocol. `www.example.com`
  is stored as `https://www.example.com`.
- Read API catalog 1.5. An API result without a grade names its reason: a
  security challenge, "not found" (404, 410) or a server error answered instead
  of the endpoint. 1.0.3 reports API catalog 1.5 as an unknown version.
- Read e-mail catalog 1.10. A domain whose SPF record, or a record included in
  it, authorises every sender now fails the SPF check and is graded D at best.
  1.0.3 reports e-mail catalog 1.10 as an unknown version.
- `scan_start` accepts optional `dkim_selectors` for e-mail checks. Use it when a
  domain signs with DKIM names the platform does not know. The names are part of
  the request: repeat a `request_key` only with the same list.
- Without a plan, an account with a confirmed address can start up to five free
  scans a day, shared by REST, MCP and CI. `usage_get` returns them as
  `free_checks`; four new 429 codes name the reason for a refusal. See
  "Free scans" in the README.
- E-mail checks accept an email address, a web address or a domain with umlauts.
  Only the domain is sent; the part before the `@` never leaves this process.

## 1.0.3

Use this version with the current platform. Versions up to 1.0.2 report Web
catalog 1.10 as unsupported and judge complete API and e-mail results as
incomplete, so their CI gate cannot pass.

- Read Web catalog 1.10: grade, findings and CI gate follow the platform
  result. An undetermined legacy TLS probe is disclosed in
  `measurement.not_evaluated`.
- Judge the completeness of API and e-mail results by the form the platform
  engine delivers. A complete API result needs no `requestFailed` flag on its
  analyzers; an e-mail check needs no `evidence`.
- API: an error probe answered with 401 or 403 is disclosed in
  `measurement.not_evaluated` instead of counting as a missing measurement.
  Every other aborted, failed or skipped analyzer still blocks the gate.
- E-mail: the six base checks (MX, SPF, DKIM, DMARC, MTA-STS, TLS-RPT) must be
  measured and the platform must rate the scan reliable. Optional checks the
  engine could not assess are disclosed in `measurement.not_evaluated` and do
  not block. `assessment.max_score` and `assessment.measured_max_score` name
  the point scale. Results for domains that send no mail are read in their own
  short form.
- A result version this client does not know is reported as
  `measurement.version_status: "unknown_version"`. The platform's score, grade
  and findings are relayed with `version_supported: false`; the CI gate fails
  with the reason `unknown_version`. Inconsistent version information yields no
  assessment.
- `report_acceptance_closed` is a definite refusal: one request, no retry,
  `temporary: false`, `uncertain: false`.
- Read the measured result or release reason after a terminal scan replay.
  Keep the original job or report ID and quota state when polling fails.
  Report an accepted redemption as successful with a warning if polling
  requires the missing `reports` scope. A new key can reserve another right.
- Match CI targets to the platform's normalization rules, check measurement
  identity, check target length after trimming, reject empty thresholds and
  explain timeouts and incomplete results.
- Allow full six-line sender addresses and up to eight onward recipients with
  their associated locations and contract fields. Count padding toward the
  sender address limit before trimming.
- Instruct agents to ask for confirmation before the first report file retrieval
  for an individual purchase. Flag the possible effect in the tool description and check local
  write access, destination and free space before requesting file bytes.
  Reserve the local name so concurrent downloads cannot both fetch the file.
- Documentation: first steps with account, plan and API key, the origin
  `https://app.wolf-agents.com` and the plan names of the portal (API,
  Reports 10, Reports 25, Reports 50). Pre-publication wording removed.
- Tests: results produced by the platform engine for Web, API and e-mail,
  positive and negative, including CI exit codes.
- Optional sender identity drafts and explicit immutable report selections; no added scan, report or payment consumption for preparation.
- Existing requests without presentation remain unchanged.
- Prepare complete processing/transfer offers, accept their exact digest only with explicit assent, and bind an accepted current agreement to further retrieval of the same original.
- Keep POST bodies unchanged during retries; acceptance and retrieval rebind replay their existing object/digest without an additional request key.
- Include presentation schemas in the package and public source export; exercise the new tools and download boundaries in packed stdio acceptance.
- Processing facts follow the server's route: within the EEA or Switzerland/New Zealand without onward recipients or private annex only the contracting party, privacy contact, access countries, role and authority are needed (an agency adds its client and the client's permission); international facts stay optional in the schema and are required by the server only where they apply.

## 1.0.2

At the time of this release, version 1.0.1 remained supported. See the 1.0.3
notes for compatibility with the current platform.

- Make `README.md` the complete English default and retain the complete German
  documentation in `README.de.md`. Keep `README.en.md` as a short compatibility
  pointer for existing links.
- Use English consistently in the public CI recipe, Agent Skill, security
  policy, changelog and release guide. Preserve API field names, error codes,
  report languages, rights and the existing Apache-2.0 license and author.
- Document registry installation of 1.0.2 when available and a local candidate
  alternative, with shared absolute Node/stdio configuration. Keep these
  instructions usable before and after publication.
- Update the release guide for the existing npm package and local staging with
  Node.js 24.22.0, npm 11.19.1 and 2FA approval. Keep CI trusted publishing and
  provenance as a separately decided future integration; its template remains
  inactive.
- Include the German README in the package and public source export, and check
  packaged documentation links and version references. REST/tool permissions
  and runtime dependencies remain unchanged.

## 1.0.1

- Keep the development lockfile as `package-lock.json` in source only. Stop
  shipping the development shrinkwrap, preventing npm 11 registry installations
  from pulling in development-only packages.
- Add a pre-publication registry-install regression with real npm installers
  and a local fixture. REST/tool permissions and direct runtime dependencies
  are unchanged.

## 1.0.0

First version.

- Local stdio MCP server `wolf-agents-mcp` with nine tools for scans, status, raw
  results, quota, report options, explicit Studio redemption, acquisitions and
  safe original downloads.
- CI client `wolf-agents-ci` with a stable request identity emitted before the
  first mutation and exit codes 0/1/2.
- Exact direct dependencies. The initial package also included a development
  `npm-shrinkwrap.json`; the resulting npm 11 registry-install issue was
  corrected in 1.0.1.
