# Releasing

This guide belongs to the source repository and is not included in the npm
package. Run its commands from the package source root. Replace example paths,
stage IDs and hash placeholders with the actual reviewed values before running
commands.

This procedure covers release 1.1.0 of the existing `@wolf-agents/mcp` package.
Check the actual registry versions and dist-tags before uploading. Never
overwrite a published version. Candidate preparation does not authorize any
registry change, including deprecation. Keep current approval and publication evidence
in the operator's release record, separately from immutable package contents.

The release path is **local `npm stage publish`**, followed by download and
verification of the staged tarball, explicit release approval and interactive
2FA approval. Use **Node.js 24.24.0 with npm 11.19.1** for packing and staging.
Test the package on stable Node.js 24.24.0 and 26.15.1, the minimum versions
in the two supported lines. Check the runtime before any npm command.
The CI trusted-publishing template remains inactive; connecting it and obtaining
CI provenance are separate future decisions.

## 1. Prepare and bind the candidate

`release/publication.json` records the package name, candidate version, exact
package file list and existing decisions on the license, public source, npm
namespace and optional MCP Registry metadata. Preserve the established
Apache-2.0 license text and author. Installation recipes must select the
documented package version. Verify availability before using the registry recipe.
The metadata does not query npm or prove that a candidate is published.

The recorded npm namespace is not proof of current account ownership, publisher
rights or 2FA. Verify those prerequisites and obtain approval for the concrete
candidate bytes before a registry upload. An absent `private` flag or a valid
local release check is not upload permission. Do not rerun the metadata/license
`apply` command as a routine release step; the initial license and source
choices have already been applied.

Verify the selected toolchain:

```sh
node --version
npm --version
```

The expected outputs for the local release are `v24.24.0` and `11.19.1`.
[Node.js 24.24.0](https://nodejs.org/en/download/archive/v24.24.0) bundles
npm 11.21.3. Supply the reviewed local npm separately. Record the actual
versions in CI and locally, and compare the candidate bytes before staging.
From the intended source commit, install locked development dependencies,
run the package checks and pack exactly once into an empty output directory:

```sh
npm ci --ignore-scripts
npm run check
npm test
npm pack --ignore-scripts --pack-destination /absolute/path/empty-release-directory
node scripts/release-check.mjs candidate --tarball /absolute/path/empty-release-directory/wolf-agents-mcp-1.1.0.tgz
node scripts/acceptance.mjs --tarball /absolute/path/empty-release-directory/wolf-agents-mcp-1.1.0.tgz
node scripts/registry-fixture.mjs --tarball /absolute/path/empty-release-directory/wolf-agents-mcp-1.1.0.tgz
node scripts/setup-acceptance.mjs --tarball /absolute/path/empty-release-directory/wolf-agents-mcp-1.1.0.tgz
```

The last command runs the documented `npx` setup in a temporary home folder with
stand-ins for the platform and the clipboard. Run it on macOS, Linux and Windows.
On Windows it needs `--real-clipboard`, which overwrites the clipboard of that
computer, so use a disposable machine there.

Retain the source commit, successful check results and candidate inventory:

- `inventory.tgz.sha256` identifies the exact compressed file distributed to
  users or uploaded to staging.
- `inventory.tgz.integrity` is the SHA-512 integrity value of that file.
- `inventory.tar.sha256` binds the uncompressed package tar, including its
  contents and file metadata.

Any source or metadata change requires a newly packed and accepted candidate;
never relabel already checked bytes. The approved local tarball is the file to
stage. A later documentation update about publication must not rewrite an
already published package.

The development `package-lock.json` stays in source only. No development
shrinkwrap is included in the customer package. A published development
shrinkwrap can install development-only packages through npm 11 even when a
local tarball installation appeared correct. The registry fixture checks this
path with a real npm installer and fixed package bytes. It does not replace
acceptance from the real npm registry after publication. Both paths must exclude
development-only dependencies from customer installations. npm 12 is a
separately qualified customer installer, not the release packer; where required,
repeat the installation checks using `--npm-cli /absolute/path/to/npm-cli.js`
for that installer.

## 2. Stage the existing package locally

After upload approval, authenticate interactively with the authorized npm
account. Keep credentials out of commands, logs and artifacts. Do not use a
long-lived token to bypass 2FA. Inspect the account and package settings; retain
the existing setting **"Require two-factor authentication and disallow bypass 2fa tokens"**.

```sh
npm login
npm stage publish /absolute/path/empty-release-directory/wolf-agents-mcp-1.1.0.tgz --access public --registry=https://registry.npmjs.org/ --tag=latest --ignore-scripts
npm stage list @wolf-agents/mcp
```

Identify the stage for the exact package and version. Download it and inspect
its identity, file inventory and content binding against the approved local
candidate. In the following template, replace the stage ID, downloaded file
path, candidate integrity and approved uncompressed-tar SHA-256:

```sh
npm stage download 'REPLACE_WITH_STAGE_ID'
node scripts/release-check.mjs published --tarball /absolute/path/downloaded-stage.tgz \
  --integrity 'REPLACE_WITH_CANDIDATE_SHA512_INTEGRITY' \
  --expect-tar-sha256 'REPLACE_WITH_APPROVED_TAR_SHA256'
```

The check must pass before final approval. Confirm package name, version,
license, intended source commit and the staged content again. Only after the
concrete staged candidate is approved for publication:

```sh
npm stage approve 'REPLACE_WITH_STAGE_ID'
npm logout
```

`npm stage approve` requires interactive 2FA. This local path does not establish
GitHub Actions provenance; registry signatures and provenance attestations are
different evidence. The package already exists, so no new-package placeholder
or bootstrap publication is required.

## 3. Accept the real registry installation

After approval, fetch the published version and its registry integrity. Verify
the downloaded bytes against that value and the approved uncompressed-tar hash.
Use a new empty directory for the registry download and another for the customer
installation:

```sh
npm view @wolf-agents/mcp@1.1.0 dist.integrity --json
npm view @wolf-agents/mcp dist-tags --json
npm pack @wolf-agents/mcp@1.1.0 --pack-destination /absolute/path/empty-registry-directory
node scripts/release-check.mjs published --tarball /absolute/path/empty-registry-directory/wolf-agents-mcp-1.1.0.tgz \
  --integrity 'REPLACE_WITH_REGISTRY_DIST_INTEGRITY' \
  --expect-tar-sha256 'REPLACE_WITH_APPROVED_TAR_SHA256'
node scripts/acceptance.mjs --tarball /absolute/path/empty-registry-directory/wolf-agents-mcp-1.1.0.tgz --install-spec @wolf-agents/mcp@1.1.0
npm install --prefix /absolute/path/empty-customer-directory --save-exact --ignore-scripts @wolf-agents/mcp@1.1.0
npm ls --all --json --prefix /absolute/path/empty-customer-directory
npm audit signatures --prefix /absolute/path/empty-customer-directory
```

Check the observed `latest` tag rather than inferring it from a successful
upload. Acceptance must exercise the installed registry package, including its
stdio tools, CI entry point, replay behavior, report confirmation and downloads.

`npm ls` must show the package and its accepted runtime dependency tree, without
development-only packages. For this candidate the reference runtime tree is
`@modelcontextprotocol/server` 2.3.1, `@modelcontextprotocol/core` 2.3.1 and `zod`
4.6.7. The acceptance script compares the actual resolution against the
non-development entries in the source `package-lock.json`; **there is no
published shrinkwrap fixing the customer tree**. Customers receive their own
installation lockfile, and transitive dependencies may resolve differently on a
future installation. A changed tree needs assessment, not an assumption that the
old acceptance still applies.

Record publication and registry-acceptance evidence separately from candidate
checks. Keep live publication status in the release record; a later source
documentation update cannot change the immutable published tarball.
Do not claim CI provenance unless its actual attestation has been verified.

## 4. Optional future CI trusted publishing — inactive

`release/publish.yml.example` in the public source export is an inactive
example, not an installed workflow. In the parent repository its source is
`release/github/publish.yml.example`; the export moves it to the public path.
The current local release does not activate that template or create a trusted
publisher binding.

A future switch requires a separate owner decision and qualification of the
complete workflow and registry setup. It would include:

1. Install the reviewed template as `.github/workflows/publish.yml` in the
   public source repository.
2. Create the protected `npm-publish` environment with the owner as required
   reviewer and a deployment rule allowing only `v*` tags. For a sole reviewer,
   do not enable a setting that prevents that person from reviewing their own
   dispatch.
3. Protect `v*` tags against unauthorized creation, changes and deletion.
4. Configure npm trusted publishing for the exact repository, workflow and
   environment, allowing staging only. Keep final publication behind download,
   content verification and interactive 2FA approval.
5. Bind the manually dispatched tag, commit, package name, version and expected
   content hash. The verification job must pack and check before dependency
   code runs. Only the staging job receives `id-token: write`, verifies the
   approved artifact independently and uploads those bytes without executing
   repository code.

CI provenance requires a qualifying public repository matching `repository.url`
and the corresponding trusted-publishing run. A template file, successful local
checks or a registry signature alone do not provide it. If CI packs a future
candidate, use its verified `inventory.tgz.integrity` for the staged-file check;
the gzip representation may differ from a separately packed local file, while
the approved `inventory.tar.sha256` content binding must still match.

## 5. Recovery

Published versions are immutable. A confirmed defective release can be replaced
by a new version; deprecation or a `latest` tag change requires its own approved
registry action. All versions before 1.0.4 carry a warning to update, because
they do not know the current check catalogs and cannot pass the CI gate. 1.0.4
stays usable without a warning.
Customers install exact versions and choose when to
switch. Already accepted platform operations remain resumable with their
original request keys.
