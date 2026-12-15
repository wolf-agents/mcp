# Changelog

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
