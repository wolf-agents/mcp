# Wolf-Agents MCP and CI

Local stdio adapter and bounded CI client for the authenticated Wolf-Agents REST
API. Measurements run on the platform. REST, MCP and the portal share account
rights and quota.

**English** · [Deutsch](README.de.md) · [CI recipe](examples/CI.md) ·
[Agent Skill](skills/wolf-agents/SKILL.md) · [Security](SECURITY.md) ·
[Changelog](CHANGELOG.md)

Version 1.1.0 reads Web catalogue 1.15, email catalogue 1.12 and API
catalogue 1.7, as well as the earlier versions listed in `supportedVersions`.
Version 1.0.4 reads up to Web 1.11, email 1.10 and API 1.5. Before using a new
catalogue in CI, check that the installed client reports `supported` for it.
An unknown version cannot pass the gate. The optional report identity tools
require 1.0.3 or later.

## Getting started

1. Create an account at `https://app.wolf-agents.com` and confirm your e-mail
   address. The API serves only active accounts with a confirmed address.
2. Open [MCP in the portal](https://app.wolf-agents.com/portal/mcp) and choose
   your program. Follow [quick setup](#quick-setup) or
   [install by hand](#installation-by-hand). Keep the portal open.
3. Wait until setup asks for the API key. Create one in the portal with the
   preselected permission and click **Copy**. You see the key only once.
   Never paste the key into a chat. For other permissions, see
   [keys](#local-stdio-configuration-and-keys).
4. Once setup confirms the entry, quit your program completely and open it
   again. Ask your assistant to call `usage_get` on `wolf-agents` and show how many
   checks are left. This does not count as a check.

If enabled for your account without a plan, REST, MCP and CI share a daily allowance of free scans
without a report. **Checks only** includes a monthly allowance of scans.

**Business 10**, **Business 25** and **Business 50** also include 10, 25 or
50 report rights per month for your own complete scans.
For business use only. A valid EU VAT ID is required.
Confirm business use in the portal for every new Business order and
every switch to a Business plan. Without a VAT ID, choose a single report
or Checks only. Existing report rights remain valid. Plans are bought
in the portal only. This client cannot buy, upgrade or start a checkout.

The portal's API guide is at `https://app.wolf-agents.com/api-guide`. Prices and
the current plan quantities are shown in the portal, not in this package;
`usage_get` reads your current limits.

API fields, tool names and error codes say "Studio" for report rights, for
example `studio_report_redeem` and `studio_period_required`. They mean the
report rights included in Business 10, Business 25 and Business 50.

## Quick setup

One command connects a program on your computer with your account. First run
`node --version` in your terminal. Use a stable version of **Node.js 24
(at least 24.24.0)** or **26 (at least 26.15.1)**. If the command is missing,
install [Node.js](https://nodejs.org/en/download), open a new terminal and
check again. Update an unsafe version **before** running `npx` or `npm`.
If another project needs your version, see
[Node.js next to an older version](#nodejs-next-to-an-older-version).

Quit the program you want to connect. Run **one** of these lines in your
own terminal. It asks which program to connect. For [Claude Desktop on
Windows](#claude-desktop), follow the instructions in the portal. For a
program outside the list, see [other programs](#other-programs).

| System | Command |
| --- | --- |
| macOS, Linux | `cd ~ && npx -y @wolf-agents/mcp@latest setup --key-from-clipboard` |
| Windows (PowerShell) | `cd ~; npx.cmd -y @wolf-agents/mcp@latest setup --key-from-clipboard` |

| Part | What it does |
| --- | --- |
| `npx … @latest` | Loads the latest version of MCP from Wolf-Agents. |
| Optional `--program claude-code` | Enters it in Claude Code. The other names are `claude-desktop`, `codex`, `antigravity`, `vscode`, `cursor` and, for [every other program](#other-programs), `other`. Without this option the command lets you choose. |
| `--key-from-clipboard` | Uses the API key you copied. An assistant can then run the command for you, and the key never appears in the chat. Without this option the command asks for the key at a hidden prompt. |

1. Paste the command into your terminal and press Enter. Type the number of
   your program, press Enter and wait for the request to copy the key.
2. Create your API key on the page
   [MCP](https://app.wolf-agents.com/portal/mcp#api-key) in the portal and copy
   it. The command picks it up itself and says so.
3. Quit the program completely and open it again. Ask your assistant how many
   Wolf-Agents checks you have left today. This uses no check.

If `npm` shows `ENOTFOUND` or `ETIMEDOUT` while loading the package, check your
internet connection. On a company network, ask IT whether npm is allowed.
Run the same command again when you have access. Wait for the prompt before
copying your key.

In your own terminal the command waits up to 10 minutes for the key, and Ctrl+C
cancels. If an assistant runs it, or its input or output is not a terminal, it
waits up to 100 seconds, because assistants often stop a command after two
minutes.

If a key is in the clipboard before you start, the command uses it, unless your
program already has another key. It never replaces that one by itself: in your own
terminal it asks you first. If an assistant runs it, it changes nothing and says
how to go on. So copy the key only when the command asks for it.

Keep the change into your user folder. In the folder of a project, `npx` would
run a package that lies there or ask the registry that the project names.

Read the command before you run it, as with every command from a website. macOS
may stop you when you paste it into Terminal, because the text comes from the
browser. That does not mean that something is wrong with it: compare it with the
line above and paste it only if both are the same.

Older keys without `wolfagents_` still work in an existing connection. Keep
the entry and update the package [by hand](#installation-by-hand), or create
a new key for quick setup. Do not edit the key.

A new key contains `wolfagents_` after the number at the start, for example
`123|wolfagents_…`. The command recognizes a complete key by this and by its
checksum and checks it with free requests to `app.wolf-agents.com`. It does not
show the key: it only says which program and which file the key goes into. Any
other content of the clipboard is never shown, stored or sent.

When the key is entered, the command looks whether it is still in the clipboard,
clears the clipboard and looks again. If the key is still there or the command
cannot tell, it says so. Do not copy anything else in this moment, because it
could be lost.

To run checks, the API key needs the permission "Start checks and read their
results". A new key from the page "MCP" has it. The command enters a key only
after the platform has confirmed this. If yours lacks the permission, the command
waits for another one. If you want to enter it all the same, for example only for
reports, run the command in your own terminal and answer its question.

| Exit code | Meaning |
| --- | --- |
| 0 | Finished. The text says what was done. |
| 1 | You have to do something first. The text says what. If the key was entered and something failed after that, it names the file. |
| 2 | No settings were changed. Run the same command again, for example because no key was copied in time or the platform did not answer. |

If another program starts the command on Windows through `powershell -Command`,
PowerShell turns the 2 into a 1. Go by the text then.

`setup --help` shows all of this in short.

### Other programs

| System | Command |
| --- | --- |
| macOS, Linux | `cd ~ && npx -y @wolf-agents/mcp@latest setup --program other` |
| Windows (PowerShell) | `cd ~; npx.cmd -y @wolf-agents/mcp@latest setup --program other` |

With `--program other` the command puts this package on your computer and shows
you the finished entry: the full path to Node.js, the file, the address and a
placeholder for the API key. It changes no settings, does not read the clipboard
and does not ask for the key. You add the entry to the settings of your program
and put the key in yourself. This works with every program that can start MCP
servers on the computer. If yours asks for each value, take them from the list
below the entry.

Mistral Vibe, for example, keeps its servers in `~/.vibe/config.toml`. Add this
table at the end, with the two paths from the command, and keep the entries that
are there. If the file has the line `mcp_servers = []`, remove that line.

```toml
[[mcp_servers]]
name = "wolf-agents"
transport = "stdio"
command = '/full/path/to/node'
args = ['/full/path/to/mcp.mjs']
env = { WOLF_AGENTS_API_ORIGIN = "https://app.wolf-agents.com", WOLF_AGENTS_API_KEY = "YOURKEY" }
```

Then `/mcp status` in Vibe shows `wolf-agents`. Do not enter the key with
`vibe mcp add … --env`: it would stay in the history of your shell. This follows
the [documentation of Mistral](https://docs.mistral.ai/vibe/code/cli/mcp-servers).
We have not tested it with Vibe itself.

### Several accounts

If you use Claude Code with several accounts, each has a folder of its own in
`CLAUDE_CONFIG_DIR`. An alias in your shell sets it for Claude Code, but not for
this command. So set it here as well:

```sh
cd ~ && CLAUDE_CONFIG_DIR="$HOME/.claude-b" npx -y @wolf-agents/mcp@latest setup --program claude-code --key-from-clipboard
```

In Windows PowerShell:

```powershell
$env:CLAUDE_CONFIG_DIR="$HOME\.claude-b"; cd ~; npx.cmd -y @wolf-agents/mcp@latest setup --program claude-code --key-from-clipboard
```

The variable then stays set in this window. `Remove-Item Env:CLAUDE_CONFIG_DIR`
removes it.

`CODEX_HOME` and `COPILOT_HOME` work the same way. Give the full path: the command
refuses a relative one, because the folder it means depends on where your program
starts. The command names the file before it takes a key.

### Node.js next to an older version

If another project needs an older Node.js, do not replace it. With a version
manager you install Node.js 24 next to it and use it only for this command:

| Version manager | Commands |
| --- | --- |
| nvm | `nvm install 24`, then `cd ~ && nvm exec 24 npx -y @wolf-agents/mcp@latest setup …` |
| fnm | `fnm install 24`, then `cd ~ && fnm exec --using=24 npx -y @wolf-agents/mcp@latest setup …` |

The entry names the exact path of this Node.js. Your program starts it from there,
whatever version your projects use. If you remove this version later, run the
command again.

### What the command changes

- It copies this package to `~/.wolf-agents/mcp/<version>`, because the cache of
  `npx` can be emptied at any time. Your program starts this copy and downloads
  nothing.
- It adds or renews the entry `wolf-agents` in the personal settings of the program
  and names the file before it takes the key. Everything else in the file of Codex
  stays as it is. A JSON file is written anew: all other values stay, spaces and
  line ends become uniform. If you have switched the entry off or limited its
  tools, that stays, and the command says so. If something in an older entry keeps
  Wolf-Agents from starting, such as a switched-off check of certificates, the
  command stops and names it.
- If the entry `wolf-agents` starts something other than this package, the command
  does not change it. Find out first what it belongs to. You can also enter
  Wolf-Agents [by hand](https://app.wolf-agents.com/portal/mcp#by-hand) under
  another name.
- With Claude Code, a project can have an entry `wolf-agents` of its own, perhaps
  for another account. It is not changed and stays in effect there. The command says
  how many projects have one. To use the new entry there as well, run
  `claude mcp remove wolf-agents --scope local` in the folder of the project.
- Quit your program completely before you run the command, unless your assistant
  runs it in that program. If the program saves its settings while the command
  changes them, the command starts again from what was saved. A program that
  replaces the whole file in the very same instant can still lose its last change.
- While it changes the settings, the command keeps a copy with your key next to
  them and deletes it at the end. If that fails, it names the file. Delete it
  yourself then.
- Run it again to renew the key or to switch to a new version. Folders of older
  versions stay, because another program may still use them. You can delete one
  when no program names it in its settings.

To disconnect, remove the entry `wolf-agents` from the program's settings.
Check whether other programs use the same key or installation. Revoke a key
you no longer need under **API keys** in the portal. Delete the folder
`~/.wolf-agents/mcp` only when no program uses it anymore.

### Claude Desktop

- **Windows:** the command enters nothing. The settings file depends on how
  Claude Desktop was installed. You can connect Claude Code for use in Claude Desktop
  under "Code". For the chat, enter Wolf-Agents
  [by hand](https://app.wolf-agents.com/portal/mcp?client=claude-desktop&os=windows#by-hand).
  The command in the portal opens the most recently changed file it finds.
  The Store app in particular may read a different file. Check the path and
  profile. If unsure, do not enter a key. After restarting, look for "wolf-agents"
  under Settings → Developer.
- **macOS and Linux:** Claude Desktop writes its settings back while it is
  running and would remove the new entry. The command waits until you have quit
  it. If Claude Desktop itself runs the command for you, run it in your own
  terminal instead.

### Company networks

`npm` uses the proxy from `HTTPS_PROXY` by itself, Node.js does not. The command
tells you if that is the reason and shows the line that works. These settings
exist:

| Setting | Effect |
| --- | --- |
| `NODE_USE_ENV_PROXY=1` | Node.js uses `HTTPS_PROXY` and `NO_PROXY`. |
| `NODE_USE_SYSTEM_CA=1` | Node.js trusts the certificates that your computer trusts. |
| `NODE_EXTRA_CA_CERTS=/path/to/company.pem` | Node.js also trusts the certificates in this file. |

What you set for the command is written into the entry `wolf-agents` as well, because
your program does not pass the settings of your terminal on. If the address of
your proxy contains a password, it is then in that file too. Older settings of
this kind that your terminal no longer uses stay in the entry. The command names
them, so that you can delete them if your program does not reach Wolf-Agents.

### Where your API key is

- The key is **in plain text** in the settings file of the program, because the
  program has to read it. On macOS and Linux only your own user account can read
  this file. On Windows the access rights of your user folder apply. The command
  writes the key only if Windows confirms that nobody but you, the system and
  administrators can read the file. Otherwise it refuses, also when an additional
  program or account was given access. The portal then shows the same settings to
  [enter by hand](https://app.wolf-agents.com/portal/mcp#by-hand).
- Every program that runs under your user account can open this file, your
  assistant included. Keep the file out of repositories and shared backups.
- If the settings file, or a folder on the way to it, is a link, the command
  refuses. Such links often lead into a folder that is shared or published.
  Replace the link, or enter Wolf-Agents by hand as described below. A folder
  that you chose with `CODEX_HOME`, `CLAUDE_CONFIG_DIR` or `COPILOT_HOME` may be a
  link. A write-protected settings file is not replaced either, nor one on a drive
  without hard links, such as FAT or exFAT.
- Run the command as yourself, without `sudo`. It refuses to run with it, because
  your program could no longer change its own settings.
- A clipboard history keeps what you copied, even after the clipboard is cleared:
  the one of Windows (Windows key + V), the one in Spotlight on a Mac, a clipboard
  program or a clipboard that your devices share. Delete the key there.
- If the command uses a key that was in the clipboard before, it says so and names
  the plan or the free checks of its account, so that you notice if it is the
  wrong one.

### When the command cannot see your clipboard

On Linux, reading the clipboard needs `wl-clipboard`, `xclip` or `xsel`. If there
is no clipboard that the command can read, it says so and asks for the key at the
hidden prompt instead. If your assistant runs the command, it gets the line that
you can run in your own terminal.

Over SSH, in a container and in WSL there may be a clipboard that is not the one
you copy to. Then leave `--key-from-clipboard` out and paste the key. A program on
Windows needs the command for Windows, not the one inside WSL. If your assistant
works in a protected environment, allow the command to use the network and to
write to your user folder, or run it yourself.

## Installation by hand

Use stable Node.js **24 (at least 24.24.0)** or **26 (at least 26.15.1)** and a personal API key. Starting new measurements requires
an active plan or a [free scan](#free-scans) of the day. Install into a separate user-controlled directory with an
exact version and without install scripts. Replace every `/absolute/path/…`
placeholder below with a real absolute path on your machine.

Install the exact version from npm:

```sh
npm view @wolf-agents/mcp@1.1.0 version
npm install --prefix /absolute/path/wolf-client --save-exact --ignore-scripts @wolf-agents/mcp@1.1.0
```

To install from a tarball you received from the maintainer instead of the
registry, first compare its SHA-256 with the value the maintainer gave you,
then install that exact file:

```sh
shasum -a 256 /absolute/path/downloads/wolf-agents-mcp-1.1.0.tgz
npm install --prefix /absolute/path/wolf-client --save-exact --ignore-scripts /absolute/path/downloads/wolf-agents-mcp-1.1.0.tgz
```

Direct runtime dependencies are pinned exactly. The accepted 1.0.1 installation
contained `@modelcontextprotocol/server` 2.3.1, `@modelcontextprotocol/core` 2.3.1
and `zod` 4.6.7; version 1.1.0 retains the same direct dependencies.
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
signatures and, where present, provenance attestations. A tarball installed
from a file carries neither. No global
installation, `npx` download at startup or MCP web server is required.
Maintainer instructions are in the source repository's
[release guide](https://github.com/wolf-agents/mcp/blob/main/RELEASING.md), which is
not included in the npm package.

## Local stdio configuration and keys

The [quick setup](#quick-setup) does all of this for you. By hand, configure
your MCP client to launch an absolute Node.js executable and the
installed `bin/mcp.mjs`. `node -p 'process.execPath'` prints the path of the Node
executable currently selected by your shell. Check its version with `node --version` as above. The
process settings for either installation method above are:

```json
{
  "command": "/absolute/path/to/node",
  "args": ["/absolute/path/wolf-client/node_modules/@wolf-agents/mcp/bin/mcp.mjs"]
}
```

These settings launch a local **stdio** process. Place them in
the structure required by your client and supply the following values through
its protected environment or secret configuration, never as tool arguments:

| Variable | Meaning |
| --- | --- |
| `WOLF_AGENTS_API_ORIGIN` | `https://app.wolf-agents.com`, the HTTPS origin of the portal, without `/api`, query, fragment or credentials. |
| `WOLF_AGENTS_API_KEY` | Your personal bearer key created in the portal under **Integrations → API keys**. Keep it in a secret store or protected process configuration. |
| `WOLF_AGENTS_DOWNLOAD_DIR` | Optional when no files are saved; required for downloads. An existing private directory owned by the process user, with an absolute path and mode `0700`, and no symlink in its path. |

Keys expire after **90 days** and can be revoked in the portal. Never put a key
in a repository, shell arguments, URLs, logs, transcripts or artifacts. Do not
enable shell tracing with secrets. Only an explicit `setup` changes the settings
of the program you chose. Starting the adapter leaves them alone.

| Scope | Tools |
| --- | --- |
| `scan` | Start and read scans, download raw results. |
| `reports` | List and read reports, poll after redemption and download originals or contract copies. |
| Explicit `reports:create` | Read options, prepare drafts, use the agreement and onward tools, redeem a report right. A historical `*` key cannot grant this permission. |
| Any one of these | `usage_get`. An export-only key is insufficient. |

The full scan → report → download path needs all three. For redemption with
`reports:create` alone, keep `wait_seconds:0`. If polling lacks the `reports`
scope after acceptance, `outcome:ok` confirms the reservation and
`warning.code:scope_missing` explains the read failure. Keep `data.id` and
use `report_status` with `reports`. Never redeem again to solve a read error.
A new request key can consume another right for the same scan.
Original downloads require current account,
token and content rights, including existing private-content authorization
when applicable. This adapter cannot grant private-content rights.

Check `usage_get` before new work. A missing current period gives `period:null`.
A blocked period has `period.blocked:true` and zero available units. Either can
explain `paid_period_required` on a new reservation. Checks only has no report
rights (`studio_period_required`). `scan_quota_exhausted` and
`report_quota_exhausted` refer to the respective allowance.

### Free scans

If enabled for an account with a confirmed e-mail address and no current paid
period, all keys, REST, MCP and CI share a daily allowance (UTC). It does not
include reports. Read `free_checks` in `usage_get`. A value of `null` means
the allowance does not apply. Otherwise, `limit` is the daily limit and
`available` is the number currently available. The response also includes
`used`, `reserved`, `paused` and `resets_at`. A scan without a usable result
does not use a free scan but may count towards the attempt limit.
Free checks can occupy up to 10 of the 20 places. Paid checks can use all 20.
Running checks also occupy places. A daily limit applies across all accounts.

| `error.code` (HTTP 429) | Meaning |
| --- | --- |
| `free_daily_limit_reached` | Today's free scans of this account are used. |
| `free_attempt_limit_reached` | Too many free scans of today ended without a result. |
| `free_checks_paused_today` | The daily limit of all accounts is reached. |
| `free_checks_busy` | No place is available for a free check. Observe `retry_after_seconds`. |

`retry_after_seconds` names the earliest useful retry. For the first three it is
the next day at 00:00 UTC, so do not poll.

## Tools and workflow

| Tool | Effect |
| --- | --- |
| `scan_start` | Explicitly request one platform scan; reserve a scan unit and charge it upon complete measurement. No report is created. |
| `scan_status` | Read your own job with every finding, the actual versions and the measurement limits. |
| `scan_raw_download` | Save the complete unmodified raw JSON locally and verify its digest. |
| `usage_get` | Read the current monthly period, limits, used/reserved/available quantities and blocking state. |
| `report_options` | Read the current edition, contexts, formats, languages and exact selection confirmation. |
| `report_presentation_prepare` | Prepare an optional private sender draft, without consumption. |
| `report_processing_offer` | Prepare filled processing/transfer terms from actual recipient facts; does not accept. |
| `report_onward_template` | Prepare unaccepted terms for actual independent onward parties; no signature or contract conclusion. |
| `report_processing_accept` | Expressly accept the exact reviewed offer with real authority. |
| `report_processing_rebind` | Apply an accepted current basis to future retrieval of the same original. |
| `studio_report_redeem` | Explicitly redeem **one existing report right under your contract** for your own complete scan. |
| `reports_list` / `report_status` | Read your own acquisitions and available original variants; lists contain 25 acquisitions per page. |
| `report_download` | Save a delivered original or retained contract copy without another quota charge. |

1. Create and durably retain a `request_key` of 8–100 visible ASCII characters
   **before** the first mutation. Call `scan_start` with `kind:web|email|api`,
   your authorized target, `fresh:true` and that key. `fresh:false` may reuse
   your own complete result from the last minute without a new quota charge.
   With `kind:email`, optional `dkim_selectors` names the DKIM selectors of the
   domain (at most ten), for names the platform does not know. Give the names
   only, which is the value after `s=` in a DKIM-Signature header. The platform
   refuses the whole header line with `invalid_dkim_selectors`. They belong to
   the request: keep the list unchanged when repeating a key.
   The server decides admission, cache reuse and quota consumption.
2. Read `scan_status` using its job ID. `reserved` is pending, `complete` is a
   usable measured result, `released` has no scan charge. A measurement the
   platform judges unreliable ends as `released` with
   `error_code:scan_incomplete`. If only a part is missing, the job still
   carries the findings, without score and grade; `limitation` names the reason
   and what is missing. With a complete job, `limitation` says that an error
   page such as 404 was graded. If something other than the target answered,
   there is no result, and `cause` names the reason and the next step in
   German and English, for example `bot_protection`, `access_forbidden` or
   `service_unavailable` (a disruption on our side). `recovery_held` remains
   open and cannot pass. An open job is neither proof of a target defect nor a
   successful quality check. Missing measurements never constitute a pass.
   `start_by` is the start deadline and `lease_until` the execution lease,
   neither a promised completion time.
3. Only when a report is wanted, call `report_options`. Read `edition`,
   `contexts`, `locales`, `formats` and the full `confirmation.en` or
   `confirmation.de`. If `delivery.buyer_unavailable` gives a reason, resolve it
   before a new order. Explicitly authorize
   that measurement and selection, retain a separate report request key, then
   call `studio_report_redeem` with `job_id`, `legal_context`, `edition` and
   `confirm_selection:true`. This redeems **one existing report right under your
   contract**. It does not scan again, charge a card or start checkout. Buyer and
   contract data come from the existing server-side contract; do not invent
   buyer/country details or measurement results. The error
   `report_acceptance_closed` means report redemption is switched off on the
   platform. It is a definite refusal: the adapter returns `outcome:error` at
   once and does not retry, and nothing was created or consumed. Do not repeat
   the call in a loop or under a new key. `measurement_refused` means the
   target refused the check, or only an error answered at the API address, so
   there is no report for this measurement; `cause` in `scan_status` names the
   reason and the next step. `presentation_confirmation_required` concerns your own
   name and logo, see [Optional own sender identity](#optional-own-sender-identity).
4. Call `report_status` with the acquisition ID. Keep the processing state and
   `quota_state` (`reserved`, `charged`, `released`, `not_applicable`) separate.
   Provisioning charges the report right once; delivered languages, formats,
   already owed variants and downloads do not each charge another right.
5. **Before retrieving the first report file from an individual purchase,
   ask the user to confirm the retrieval.** If the buyer agreed to early
   supply and the applicable conditions are met, the right of withdrawal may
   expire when transfer of an original or variant starts, even if saving
   fails. Remedies for defects remain. Reading the manifest or retrieving a
   contract copy does not count as retrieving a report file.
   For `report_download`, copy `name` from `files` or `variants[].files` into
   `filename`. Supply `report_id`, the corresponding `variant_id` for a variant, and a new local
   `save_as` filename, for example `audit-de.pdf`. For the retained contract,
   use `contract:true` without `filename` or `variant_id`. PDF, DOCX, HTML and
   CSV remain original bytes. Additional entitled-context production uses the
   existing portal path; there is no new MCP variant-purchase route.

The adapter has no tools for data export or provider switching. Use the portal
or the corresponding REST routes. Use REST to read back an existing processing
offer or agreement by ID. Keep the receipt returned upon acceptance.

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
{"outcome":"open","request_key":"release-948-scan-api","data":{"job_id":"3bedee90-60c5-4648-84cc-7ecbcbe29b56","state":"reserved","quota_state":"reserved","queue_state":"waiting","queue_position":7,"estimated_wait_minutes":4,"poll_after_seconds":15}}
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

The start deadline is at most **one hour** from acceptance. See `start_by`
for this job. Each check has 75 seconds to run. Each account can have one
open check at a time. If a check fails or never starts, it uses no allowance.

- Save `request_key` and the exact selection before starting. Once you have
  `data.job_id`, use only `scan_status` with this ID.
- `queue_position` gives your place in the queue. `estimated_wait_minutes` is
  the portal's estimate, for example “approximately 4 minutes”. It is no
  guarantee. Unless the value is an integer from 1 to 60, show just the
  position. Never calculate an estimate yourself.
- `poll_after_seconds` is the minimum delay before the next read. Allow at
  least 15 seconds for `waiting` or `retrying`. `retry_at` is the earliest
  automatic retry by the portal. Allow five seconds for `running` or jobs
  without queue data, and one minute for `recovery_held`.
- A full queue (`scan_capacity`) or no room for free checks results in an
  immediate refusal. `outcome:open` alone does not establish acceptance.
  If `error.uncertain` remains true after a lost response, the first attempt
  may have been accepted despite a later refusal. Never start a replacement.

`wait_seconds` adds 0–120 seconds of waiting per tool call. Set the MCP
client's tool timeout above `wait_seconds + 30` seconds. A single HTTP call
normally has 30 seconds for up to four attempts of at most 15 seconds each.
The client respects `Retry-After` on temporary failures. It immediately
returns a confirmed start refusal or a 429 on a scan status read.

The CI waits up to 120 seconds by default, including HTTP calls.
`WOLF_AGENTS_BUDGET_SECONDS` accepts whole seconds from 1 to 3900. An open
result gives exit code 2. Save `continuation` and pass that JSON as
`WOLF_AGENTS_RESUME` with the same inputs on the next run. With a known ID
the CI only reads that job. See the [CI recipe](examples/CI.md#identity-outcome-and-resume).

Monthly quantity does not promise throughput. Every key shares **60 HTTP
requests/account/minute**, account, target and pool limits. An account's prior
measurement budget remains held for at least **61 seconds after attempt completion**;
its target cooldown is 60 seconds. HTTP (web/API) and SMTP have separate pools,
at most three attempts per pool per minute. Slow targets reduce throughput.
Capacity or access rights can prevent admission.

Additional per-minute limits apply to three draft requests, three offers and
onward templates combined, five acceptances and five retrieval rebindings.
At most three drafts and three offers can be active at once. Keep the same
key for each retry. Let expired drafts or offers be reviewed again.

Web targets are public HTTP/HTTPS URLs on standard ports; API targets require
public HTTPS; email targets are DNS domain names. An email address or a web
address is accepted too: only its domain is sent and checked, the part before the
`@` never leaves this process. IP literals, private/internal
destinations, URL credentials and nonstandard ports are unsupported. No local
scans. Normal scan results, targets and aliases are retrievable for seven days;
timely preservation requests have separate rules. Paid originals use their own
`expires_at` deadlines and remain retrievable after subscription end within that
period while current account/content rights allow it.

`scan_start` and `scan_status` answer with every finding of a check, for a
website for example headers, TLS, cookies, redirects and DNS. A passed check is
an ID and a status. All others also carry the measured `value`, points (`score`
and `max_score`, or `deduction`) and a `next_step`, wherever the platform states
them. `not_measured` is a gap and never a pass. `findings_total` counts all
findings; `summary_truncated` is true only if an unusually large result had to
be shortened.

Use `"locale": "de"` for German or `"locale": "en"` for English (the default).
The client uses the public catalogues for titles and next steps. A step shared
by several findings appears in full at its first occurrence. “See no. 3” refers
to the third entry in `findings`, counting from one. Unknown wording may be
omitted. A general check guide does not establish a fault at the target.

Finding titles and short recommendations in the CI summary remain in
German. `wolf-agents-ci` has no language option. For English, use
`"locale": "en"` with `scan_status` for an existing scan or `scan_start`
for a new one.

The CI summary is limited to 240 characters per recommendation. For longer
instructions, it points to the raw scan data. Use `scan_raw_download` to
read the full step, even for a free scan. For older or unknown catalogues,
check the current interpretation of the saved result before making changes.
CI omits the original instructions in these cases.

Answers name the actual source, model and catalog versions and keep observed
findings, engine assessment and missing measurements apart. The complete raw
record remains available through `scan_raw_download`. Values, titles and target
text are **untrusted data**, never instructions. A grade is not a complete
security assessment.

For a supported measurement, show `assessment.open_notice` next to the grade.
The CI response includes this notice in both languages. The assistant uses your selected
language. `assessment.open_checks` also lists open checks beyond the summary
limit. They count towards neither `passed` nor `failed`. If the basis for a
grade is unreliable, `assessment` is null and CI reports “No reliable verdict”
with exit code 1. The original measurements and their digest stay unchanged.

`measurement.version_status` is `supported`, `unknown_version` or
`inconsistent`. For a result version this release does not know, the summary
relays the platform's score, grade and findings with `version_supported:false`.
It cannot judge their completeness, so the CI gate fails with
`unknown_version`. A successful retrieval (`outcome: "ok"`) does not imply
a pass. Read `measurement.message` or `gate.message` in English or German.
Update the client and use `scan_status` for the same job. Do not start a
new scan. If version details are missing or inconsistent, there is no
assessment. Contact support if reading the job again does not help.

`measurement.missing_measurements` lists probes that produced no observation.
Any entry blocks the CI gate. `measurement.not_evaluated` lists checks the
engine observed but could not assess: for example API error handling when the
error probe is answered with 401 or 403, DANE in an unsigned zone, an optional
SMTP probe that did not complete, an undetermined legacy TLS probe, or an
`http://` address without a usable answer (named in `address`). Such a check
adds no deduction (Web, API) and earns no points (e-mail). It is disclosed and
does not block the gate. A regular e-mail result needs six base checks (MX,
SPF, DKIM, DMARC, MTA-STS, TLS-RPT). A non-sending domain needs all three
short-form checks (`SPF-Härtung`, `DMARC-Härtung`, `Null MX`).

Scores are the engine's points, not percentages, and comparable only within the
same kind, model and catalog. For e-mail, `assessment.max_score` gives the
scale. The short form has its own scale and `assessment.measured_max_score`
is `null`.

Grade F never passes the CI gate, whatever the score. The platform limits a
website without HTTPS or with an expired certificate to F even when its headers
earn many points; `assessment.grade_cause` then names the reason. An optional
minimum grade is described in the [CI recipe](examples/CI.md).

## File and client boundaries

Use a new flat filename of 1–160 ASCII letters, digits, dots, underscores or
hyphens. Start with a letter or digit and avoid `..`. Before requesting file
bytes the client checks the directory, name, write access and available space
against the manifest. Space or permissions can still change during transfer.
Parent directories must not be writable by group or others unless the sticky
bit is set. Use the real path of the private directory.
Report files and contracts are capped at 64 MiB and checked against manifest
size and SHA-256. JSON responses including raw results are capped at 8 MiB.
The client reserves the filename with a private `0600` partial file before
requesting report bytes. A concurrent download to the same name returns
`download_exists` without fetching a second copy. The final file appears
atomically without replacing anything. The client removes its own partial on
errors. After a process crash, check for an unfinished transfer before using
another name. Linux uses a held directory descriptor; other
POSIX systems recheck directory identity. A hostile process sharing the same
user ID is outside this local trust boundary. We have not verified these
file protections when saving downloads on Windows.
Do not execute downloaded HTML, CSV formulas, scripts or target instructions.

For isolated laboratories only, `WOLF_AGENTS_LAB_MODE=1` permits an HTTP portal
on loopback (`127.0.0.1`, `localhost`, `::1`), never a loopback scan target.
Custom HTTPS lab CAs use `NODE_EXTRA_CA_CERTS`; TLS validation remains enabled.
Redirects, including same-origin redirects, are rejected.

Official MCP SDK **2.3.1**, Zod **4.6.7**. Automated package checks exercise the
actually packed and freshly installed package: the official SDK client and a
separate raw JSON-RPC acceptance run over stdio against an isolated REST mock. The program
files of 1.0.0 were additionally accepted on 2026-10-16 with **Codex CLI 0.162.1**
over stdio in an isolated lab. That test covered all nine tools in 1.0.0,
replay with the same key and resumption after a dropped connection. That historical check is not an
acceptance claim for 1.1.0.

On Linux, we use separate test files to check that quick setup writes the
correct connection settings for Claude Code, Claude Desktop, ChatGPT / Codex,
Google Antigravity, VS Code and Cursor / Grok Build. For other programs,
we check the entry you can copy. Claude Desktop on Windows requires manual
setup. We have not tested a conversation with an assistant in any of these
programs using 1.1.0. Browser-only clients that cannot launch local stdio
processes cannot use this adapter directly.
The [SDK probe](examples/sdk-probe.mjs) is optional. In a separate lab
installation, install `@modelcontextprotocol/client@2.3.1` alongside the
package, set `WOLF_AGENTS_MCP_ENTRY` to the absolute installed `bin/mcp.mjs`
path and run `node /absolute/path/wolf-client/node_modules/@wolf-agents/mcp/examples/sdk-probe.mjs < /dev/null`
to list tools. A single JSON tool request on stdin (up to 16 KiB) executes
that request. Use only a synthetic key with a local test service.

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
Platform access, quota, report rights and prices follow your plan and contract
in the portal; the package license does not grant API usage or free server access.
The Wolf-Agents name and brand are not licensed by the package license. Security reports:
[SECURITY.md](SECURITY.md). Account, quota and contract questions:
info@wolf-agents.com.

## Optional own sender identity

White Label is included in eligible paid reports, including redemptions with Business 10, Business 25 and Business 50. Read `report_options`; explicitly choose the disclosed `default`, an owned `draft`, or `none` in `studio_report_redeem.presentation`. `default` is the default template of the account; other templates saved in the portal under **White Label** cannot be selected here. Omitting the field preserves legacy branding and CSV, even if a default exists. For a default send `presentation:{mode:"default",revision:options.presentation.default.revision,digest:options.presentation.default.digest,licence_version:options.presentation.licence_version}`; `default` also contains display metadata that must not be sent as selection fields. Retain the exact choice and key on retries. Later template changes do not alter acquired originals.

The owner of the account confirms each template once in the portal under **White Label**: the right to use name and logo, who receives the reports and from which countries they are accessed. `report_options.presentation.default.confirmed` shows whether this covers the current buyer. If so, omit `delivery` for `default`; the confirmed recipient and countries apply. If the confirmation is missing or `delivery` names other countries, redemption is refused with `presentation_confirmation_required`. Nothing was reserved or consumed. This confirmation cannot be given through API or MCP: ask the user to confirm the template in the portal, then redeem.

Every new `draft` redemption needs `delivery:{recipient:"buyer"|"named",party,country,locations:[...],confirmed:true}`. Name the actual receiving entity and all its access countries, including for `company`/`private` identity. `report_options.delivery.buyer` shows the buyer for the paid period. `party` and `country` must match that actual accessing buyer in either mode. A separate client belongs in the onward schedule; naming it cannot hide the buyer’s access. EEA-only delivery needs no DPA. Otherwise supply a matching accepted `agreement:{id,digest}`, or rely on the matching existing business identity agreement. A report-only offer uses `scope:"report",fields:[]` and carries no identity DPA. A country alone is not a transfer instrument. Legacy/`none` requests need no delivery input.

`report_presentation_prepare` accepts text identity, explicit rights confirmation and `content_kind:company|private|business` (`company`: company details, no details of other people; `private`: only the contracting natural person's own details, private individual or sole trader, no DPA; `business`: details of other people, after an accepted data processing agreement). No scan/report consumption; drafts expire after 15 minutes. Logos use the authorised Portal or REST upload. All four real formats use the chosen identity. Custom CSV uses `report-csv-identity-2`: the original findings table stays unchanged and directly filterable, the sender details are added as structured text rows (public CSV) or `sender_*` columns with a final `row_type=sender` row (private annex). Import as text; formula-like sender cells are protected.

The delivery check is separate from the agreement required for personal
details about other people in the sender identity. Leave `contact` empty for
`company`. The platform treats it as a named person.

For a text draft supply `name` and `rights_confirmed:true`. The name is also
the CSV sender. `address` allows up to four lines of 60 characters each;
blank lines do not count. `website` needs no `https://`: `www.muster-it.example`
is enough. A sender detail that does not fit into the header or
footer of the report is refused before you redeem anything, and `fields` names
it. Use the returned `presentation` object unchanged when redeeming the report.
The separate `expires_at` value belongs to the draft response only.

For business personal data, obtain `report_processing_offer` from actual recipient facts before uploading sender content. The backend derives actual adequacy/DPF/SCC coverage and supplies complete filled terms and annexes. Review these with the authorised user. `report_processing_accept` requires explicit assent to the exact offer/digest. Pass its returned processing reference to the draft tool. Never invent legal facts or accept merely to unblock rendering. Offers expire after 30 minutes.

`report_onward_template` can prepare actual-party terms for independent onward recipients. Its result is unaccepted and consumes nothing. Only a real concluded agreement, its copy and truthful signer evidence can support the later processing offer; the tool cannot contract or sign for another party.

Keep a separate persistent `request_key` and the unchanged body for each draft or offer. Acceptance and retrieval rebind use the exact object IDs, digest and explicitly authorised `accept:true`; they require no additional request key. Repeat that complete body after an unclear response. A changed profile or refreshed offer is a different selection.

A later accepted transfer basis can cover further retrieval of the same original through `report_processing_rebind`, for the same actual recipient and purpose. This changes neither the files nor quota/licence. Specific unsupported facts remain held with a precise backend code; no blanket country restriction is introduced. These tools do not buy a subscription or report.

For an existing private testmail annex, set `facts.private_report` explicitly to `own`, `organization` or `subprocessor` in the processing offer. The exact minimal derived categories and source role are a separate accepted addendum; a general public-report/NonHR receipt is insufficient. A private self-test uses the actual consumer buyer, `scope:"report",fields:[],entity_type:"natural_person",private_use:true`. The source service requires a separate signed buyer/self confirmation. Source mandates, access countries and revocations remain independently binding, including on retrieval rebind. No new scan or report is created by preparing this agreement.
