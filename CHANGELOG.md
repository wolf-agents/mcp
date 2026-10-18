# Changelog

## 1.0.2

Version 1.0.1 remains supported.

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
