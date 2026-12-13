# The checks, and the ticket that switches each one on

`CODING_STANDARDS.md` says which checks the code must pass. This file says where each one is: which are on, what runs them, and which ticket switches on each of the others. A ticket that switches a check on changes its line here in the same commit.

A ticket's issue number on GitHub is its number plus 23.

## One command

`pnpm check` runs every check that is on, one after the other, and stops at the first that fails. The same command runs before each commit (the git hook `.githooks/pre-commit`) and on GitHub for the newest commit of every push (`.github/workflows/check.yml`).

The checks read the files in the folder, and git commits what is staged. So the hook first refuses a commit while the two differ: while a changed file is not staged, or the folder holds a file that git does not know.

| Step                 | What it runs                                    | What it refuses                                                                                                       | Settings                                 |
| -------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `check:node`         | `tools/check-node-version.ts`                   | A Node of another major version than the pinned one, which is the one inside Electron                                  | `package.json`, `devEngines`             |
| `check:decisions`    | `tools/decisions/check-decisions.ts`            | An entry in the checks' settings or a comment in the code that switches a check off, when the list at the end of `docs/rule-decisions.md` does not name it with Daniel's request | `docs/rule-decisions.md`                 |
| `check:dependencies` | `pnpm install --frozen-lockfile`, `pnpm audit`  | A package version younger than one day, a lockfile that does not fit `package.json`, a known vulnerability            | `pnpm-workspace.yaml`                    |
| `check:format`       | oxfmt                                           | A code or settings file that is not formatted                                                                         | `.oxfmtrc.json`                          |
| `check:types`        | TypeScript 7 (`tsc`)                            | Any type error, in the strictest configuration, library type files included                                           | `tsconfig.base.json`, `tsconfig.json`    |
| `check:lint`         | Oxlint with `tsrs` for the rules that need types | Any report of any rule: every rule is an error and a warning fails too. The six limits and the 18 anti-slop rules are here | `.oxlintrc.json`                         |
| `check:copies`       | jscpd                                           | Any copied block of 5 lines and 50 tokens or more, in every file of the repository except Markdown                                         | `.jscpd.json`                            |
| `check:unused`       | Knip                                            | Any unused file, export or dependency                                                                                 | `knip.jsonc`                             |
| `check:borders`      | dependency-cruiser, over the whole repository    | An import across a border, a banned package, a circular import. An import of a type counts                            | `.dependency-cruiser.json`               |
| `check:tests`        | Vitest                                          | A failing test, a run on a wrong Node, less than 90% of the Host's code covered                                       | `vitest.config.ts`                       |
| `check:secrets`      | gitleaks                                        | A secret in any commit of the history or in the staged changes                                                        | gitleaks' own rules                      |

One check is not a step of `pnpm check`: `own-code`, which compares our code with T3 Code and Orca. It runs on GitHub only. The section "The one check that runs on GitHub only" below says why.

`check:decisions` reads every entry of `.oxlintrc.json` (every named rule, also one that is on, because the rules of the anti-slop and sonarjs plugins are on only by their names; every override, each category, the plugins, the options and anything else such as an `extends`), every entry of `.oxfmtrc.json`, `.jscpd.json` and `knip.jsonc`, and every comment in a file git keeps, except Markdown, that switches off the linter, the type check, the coverage count, the copy detector, the secret scan or the formatter. The same words in a string after `//` count too; such a string is written in two parts. What it cannot see: whether Daniel really said yes to the request a line names. The lead checks each new line of the list against his answer before the merge (`docs/agents/building-a-ticket.md`, "Requests to Daniel"). It does not read the compiler's settings, `.dependency-cruiser.json`, `vitest.config.ts` or `pnpm-workspace.yaml`: a change there that loosens a check is for the review. It has tests of its own (`tools/decisions/check-decisions.test.ts`).

`pnpm land` (`tools/land.sh`) is not a check: it brings the newest commit onto `main` the way `docs/agents/building-a-ticket.md` describes. Its test runs it against a bare repository in place of GitHub (`tools/land.test.ts`).

The border rules have tests of their own (`tools/borders/borders.test.ts`): each test writes a small source tree with one forbidden import and runs the rules over it. A rule that no longer refuses its import fails `check:tests`.

## The checks of `CODING_STANDARDS.md`, "Enforced by tooling"

| Check                                                                 | State                                         | Ticket | Notes                                                                                                                                                                                                 |
| --------------------------------------------------------------------- | --------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Types: TypeScript 7 stable, strictest, whole project, zero errors     | On                                            | 1      | `tsconfig.json` covers `tools/` and `packages/`. Ticket 5 gives the Client a `tsconfig.json` of its own (browser types, JSX) and adds it to `check:types`.                                             |
| No `any`: implicit (compiler), explicit and unsafe use (Oxlint)       | On                                            | 1      | Test files have no exemption.                                                                                                                                                                         |
| Linter: every Oxlint rule an error, zero warnings, `tsrs` for types   | On                                            | 1      | Each rule that is off or has a setting of its own is in `docs/rule-decisions.md` with Daniel's decision.                                                                                              |
| anti-slop: all 18 rules, copied into the repository                   | On                                            | 1      | `tools/oxlint/anti-slop/`, with its source and licence in `UPSTREAM.md`.                                                                                                                              |
| Formatter: oxfmt                                                      | On                                            | 1      |                                                                                                                                                                                                       |
| Copied code: jscpd, zero clones                                       | On                                            | 1      | Every code and settings file of the repository; Markdown is left out (decision 23). The comparison with T3 Code and Orca is the check `own-code`, below.                                                                                                              |
| Unused code: Knip, zero unused files, exports, dependencies           | On                                            | 1      |                                                                                                                                                                                                       |
| Boundaries: Host and Client only through the contract                 | On                                            | 1      | Rule `host-and-client-meet-only-in-the-contract`.                                                                                                                                                     |
| Boundaries: only the Host's Harness module imports the Claude Code SDK | On                                            | 1      | Rule `only-the-harness-module-imports-the-claude-code-sdk`. The Harness module is `packages/host/src/harness/`.                                                                                       |
| Boundaries: no circular imports                                       | On                                            | 1      | Rule `no-circular-imports`.                                                                                                                                                                           |
| Tests: Vitest                                                         | On                                            | 1      |                                                                                                                                                                                                       |
| Tests: at least 90% of the Host's code covered                        | On, and it bites with the first Host file     | 1      | Lines, branches, functions and statements of `packages/host/src/`. A Host file without tests fails the check.                                                                                         |
| Tests: the Host's stress test, written with fast-check                | Not yet                                       | 3      | fast-check 4.11.0 and `@fast-check/vitest` are installed. A failure is kept as a test of its own with its seed in the code, so nothing is read from the environment.                                   |
| Tests: Playwright drives the real Electron window                     | Not yet                                       | 5      | The first end-to-end test. Ticket 6 adds the test on the built app, ticket 17 the main journey.                                                                                                       |
| Speed: the limits, in the real window at half processor speed         | Not yet                                       | 9      | Later tickets add their scenarios; ticket 35 measures the limits again.                                                                                                                               |
| Dependencies: no newly published package versions                     | On                                            | 1      | `minimumReleaseAge` of one day. pnpm checks the lockfile against it at every `check:dependencies`. Also on: no weaker proof of origin than before, no install script that is not allowed by name.      |
| Dependencies: a scan for known vulnerabilities                        | On                                            | 1      | `pnpm audit`.                                                                                                                                                                                         |
| Secrets: scanning before each commit and in CI                        | On                                            | 1      | gitleaks must be installed on the machine (`brew install gitleaks`).                                                                                                                                  |
| Electron: each item of the security checklist measured on against off | Not yet                                       | 6      |                                                                                                                                                                                                       |
| Limit: cyclomatic complexity per function, 10                         | On                                            | 1      | `eslint/complexity`.                                                                                                                                                                                  |
| Limit: cognitive complexity per function, 10                          | On                                            | 1      | `sonarjs/cognitive-complexity`, from `eslint-plugin-sonarjs`: Oxlint has no rule of its own for it.                                                                                                   |
| Limit: lines per function, 50                                         | On                                            | 1      | `eslint/max-lines-per-function`, without blank lines and comments.                                                                                                                                    |
| Limit: lines per file, 300                                            | On                                            | 1      | `eslint/max-lines`, without blank lines and comments.                                                                                                                                                 |
| Limit: nesting depth, 3                                               | On                                            | 1      | `eslint/max-depth`.                                                                                                                                                                                   |
| Limit: parameters per function, 3                                     | On                                            | 1      | `eslint/max-params`.                                                                                                                                                                                  |

## The checks of the note of 13 December 2026 on issue 1 ("mechanical checks")

### Borders between parts

| Check                                                                                   | State   | Ticket | Notes                                                                                                                                             |
| --------------------------------------------------------------------------------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Only the store module uses Node's SQLite (`node:sqlite`)                                | Not yet | 11     | A dependency-cruiser rule, with a test beside the others.                                                                                         |
| The contract package uses nothing except Zod                                            | Not yet | 2      |                                                                                                                                                   |
| A test of the Host reaches only the contract, the Host's entry point and the stand-ins  | Not yet | 2      | Ticket 2 writes the rule; the Host it guards comes with ticket 3.                                                                                 |
| Banned packages: Effect                                                                 | On      | 1      | Rule `no-effect`.                                                                                                                                 |
| Banned packages: any RPC library                                                        | On      | 1      | Rule `no-rpc-library`: every package with "rpc" in its name, and the libraries the rule names. A rule knows a library only by its name; another one is for the review.                                                          |
| Banned packages: any SQLite library other than Node's own                               | On      | 1      | Rule `only-the-sqlite-built-into-node`: every package with "sqlite" or "libsql" in its name, and the drivers, ORMs and query builders the rule names. Another one is for the review.            |
| Imports of types count for every border rule                                            | On      | 1      | `tsPreCompilationDeps` in `.dependency-cruiser.json`. Each test of a border rule uses an import of a type.                                        |
| The Client's state module does not import React                                         | On      | 1      | Rule `client-state-module-imports-no-react`. The state module is `packages/client/src/state/`.                                                    |
| The Host imports nothing from Electron                                                  | On      | 1      | Rule `host-imports-nothing-from-electron`.                                                                                                        |

### Bans

| Check                                                                 | State   | Ticket | Notes                                                                                         |
| --------------------------------------------------------------------- | ------- | ------ | --------------------------------------------------------------------------------------------- |
| The abort signal is never handed to the SDK                           | Not yet | 4      |                                                                                               |
| The database refuses a change or a delete of a message row            | Not yet | 12     |                                                                                               |
| No Model name in the source outside the tests                         | Not yet | 29     |                                                                                               |
| No raw colour outside `tokens.css`                                    | Not yet | 5      |                                                                                               |
| A merged migration file never changes again                           | Not yet | 11     |                                                                                               |
| Development and tests use the same major Node version as Electron     | On      | 1      | `check:node` and Vitest's start. Ticket 5 installs Electron and adds two things: its development start runs the same check, and the pinned version is compared with the Node inside the installed Electron. |

### Automatic tests

| Check                                              | State   | Ticket | Notes                                                        |
| -------------------------------------------------- | ------- | ------ | ------------------------------------------------------------ |
| Live equals reopened                               | Not yet | 12     | Each later ticket with a recording adds it to this check.    |
| A late Client sees the same                        | Not yet | 3      | A property of the stress test.                               |
| Recordings carry a seal                            | Not yet | 4      |                                                              |
| The canary                                         | Not yet | 7      | Tickets 11 and 12 repeat it against the store.               |
| The security switches of the built app             | Not yet | 6      |                                                              |
| The lifecycle table: the compiler demands every cell | Not yet | 3      |                                                              |

### To try before deciding

| Point                                                                    | Result                                             |
| ------------------------------------------------------------------------ | -------------------------------------------------- |
| The copy detector over our code and the sources of T3 Code and Orca      | It can, and it is built: the check `own-code`, below. The full run took 4 to 8 seconds and 8.4 GB of memory on the Mac. |
| A lint rule against a thrown error across a Host module's border         | Oxlint 1.97 has no such rule. `functional/no-throw-statements` from `eslint-plugin-functional` 10.0.1 runs in Oxlint and forbids every `throw` in a set of files. It does not see an error thrown by a function that the file calls. Ticket 3 decides whether to use it. |
| GitHub refuses a merge into `main` while a check is red                  | It does, when `main` is protected with both checks required and administrators included: a push or a merge of a commit whose checks are red or missing is refused, and the same commit is accepted once both are green. `docs/agents/building-a-ticket.md` says how a commit reaches `main`. |

## The one check that runs on GitHub only: `own-code`

ADR 0001 says that no code is taken from T3 Code or Orca. Agents write the Bench's code, and agents read those two repositories as prior art in every ticket, so a copied block is a likely mistake. The job `own-code` in `.github/workflows/check.yml` runs the copy detector over our repository together with the sources of both repositories, and fails on any block that our code shares with one of them.

- **Why not before each commit.** The run needs both repositories on the machine (about 1.1 GB) and 8.6 GB of memory, measured on the Mac on 13 December 2026. A fresh clone has neither. GitHub's Linux runner has 16 GB; its macOS runner has 7 GB, so this job runs on Linux and every other check on macOS.
- **A branch that changes no code does not pay for it.** The job's first step compares the pushed commit with `main`, so it sees everything the branch changes. When nothing under `packages/`, `tools/` or `.github/workflows/` changed, and neither `package.json` nor the lockfile, the job ends green in a few seconds.
- **The pin.** `tools/own-code/reference-pins.json` names one commit of each repository: the commit that the clones in `~/Projekte/dm_bench-reference/` have, because those are the files agents read. Whoever pulls those clones moves the pin in the same change.
- **By hand on the Mac.** `pnpm check:own-code` runs the same comparison against `~/Projekte/dm_bench-reference/`. It says so when a clone is at another commit than the pin.
- **The threshold.** A block counts from 5 lines and 50 tokens, the same as for copies inside our own code and jscpd's standard. A smaller threshold reports lines that any two TypeScript projects share, such as a list of imports.
- **What it does not see.** A block copied from a version newer than the pin. A copy that was reworded: jscpd compares the code as written. A block under the threshold. A file that does not parse: jscpd finds nothing in it, but such a file fails the type check. Only TypeScript and JavaScript files are compared. Two things are left out on their side: the folder `.repos/` inside T3 Code's repository, which holds copies of other projects and not T3 Code's code, and every `node_modules` folder. For these, the review still holds ADR 0001 (`CODING_STANDARDS.md`, "Our own code").
- **Its tests.** `tools/own-code/own-code.test.ts` runs the detector against a stand-in for the two repositories: a file of ours that one of them also holds is reported, also when they hold it several times, and a block that only the two of them share is not.

## What a later ticket has to know

- **A new package or module is checked from its first file.** The type check, the linter, the copy detector, Knip and the border rules read `packages/` already. Nothing has to be switched on for the contract or the Host.
- **The folders the border rules name.** The Host's Harness module is `packages/host/src/harness/`, and the Client's state module is `packages/client/src/state/`. A ticket that wants another place changes the rule and its test in the same commit.
- **A new border rule comes with a test** in `tools/borders/borders.test.ts` that shows it refusing one import, written before the rule.
- **A new dependency must be one day old**, and it is used in the same commit, or Knip reports it.
- **Node is pinned in one place:** `devEngines` in the root `package.json`. pnpm downloads that version for this folder and runs every script on it.
- **dependency-cruiser reads TypeScript files with TypeScript 6**, which it gets as a dependency of its own (`pnpm-workspace.yaml`). It cannot use TypeScript 7.0. The entry goes when TypeScript 7.1 is stable.
