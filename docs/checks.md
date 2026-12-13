# The checks, and the ticket that switches each one on

`CODING_STANDARDS.md` says which checks the code must pass. This file says where each one is: which are on, what runs them, and which ticket switches on each of the others. A ticket that switches a check on changes its line here in the same commit.

A ticket's issue number on GitHub is its number plus 23.

## One command

`pnpm check` runs every check that is on, one after the other, and stops at the first that fails. The same command runs before each commit (the git hook `.githooks/pre-commit`) and on GitHub for every pushed commit (`.github/workflows/check.yml`).

| Step                 | What it runs                                    | What it refuses                                                                                                       | Settings                                 |
| -------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `check:node`         | `tools/check-node-version.ts`                   | A Node of another major version than the pinned one, which is the one inside Electron                                  | `package.json`, `devEngines`             |
| `check:dependencies` | `pnpm install --frozen-lockfile`, `pnpm audit`  | A package version younger than one day, a lockfile that does not fit `package.json`, a known vulnerability            | `pnpm-workspace.yaml`                    |
| `check:format`       | oxfmt                                           | A code or settings file that is not formatted                                                                         | `.oxfmtrc.json`                          |
| `check:types`        | TypeScript 7 (`tsc`)                            | Any type error, in the strictest configuration, library type files included                                           | `tsconfig.base.json`, `tsconfig.json`    |
| `check:lint`         | Oxlint with `tsrs` for the rules that need types | Any report of any rule: every rule is an error and a warning fails too. The six limits and the 18 anti-slop rules are here | `.oxlintrc.json`                         |
| `check:copies`       | jscpd                                           | Any copied block of 5 lines and 50 tokens or more in `packages/` and `tools/`                                         | `.jscpd.json`                            |
| `check:unused`       | Knip                                            | Any unused file, export or dependency                                                                                 | `knip.json`                              |
| `check:borders`      | dependency-cruiser                              | An import across a border, a banned package, a circular import. An import of a type counts                            | `.dependency-cruiser.json`               |
| `check:tests`        | Vitest                                          | A failing test, a run on a wrong Node, less than 90% of the Host's code covered                                       | `vitest.config.ts`                       |
| `check:secrets`      | gitleaks                                        | A secret in any commit of the history or in the staged changes                                                        | gitleaks' own rules                      |

The border rules have tests of their own (`tools/borders/borders.test.ts`): each test writes a small source tree with one forbidden import and runs the rules over it. A rule that no longer refuses its import fails `check:tests`.

## The checks of `CODING_STANDARDS.md`, "Enforced by tooling"

| Check                                                                 | State                                         | Ticket | Notes                                                                                                                                                                                                 |
| --------------------------------------------------------------------- | --------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Types: TypeScript 7 stable, strictest, whole project, zero errors     | On                                            | 1      | `tsconfig.json` covers `tools/` and `packages/`. Ticket 5 gives the Client a `tsconfig.json` of its own (browser types, JSX) and adds it to `check:types`.                                             |
| No `any`: implicit (compiler), explicit and unsafe use (Oxlint)       | On                                            | 1      | Test files have no exemption.                                                                                                                                                                         |
| Linter: every Oxlint rule an error, zero warnings, `tsrs` for types   | On                                            | 1      | Each rule that is off or has a setting of its own is in `docs/rule-decisions.md` with Daniel's decision.                                                                                              |
| anti-slop: all 18 rules, copied into the repository                   | On                                            | 1      | `tools/oxlint/anti-slop/`, with its source and licence in `UPSTREAM.md`.                                                                                                                              |
| Formatter: oxfmt                                                      | On                                            | 1      |                                                                                                                                                                                                       |
| Copied code: jscpd, zero clones                                       | On                                            | 1      | Inside our own code. A run over our code together with the sources of T3 Code and Orca (ADR 0001) was tried in ticket 1; the result is under "Tried in ticket 1" below.                                |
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
| Banned packages: any RPC library                                                        | On      | 1      | Rule `no-rpc-library`: every package with "rpc" in its name, and `comlink` and `jayson`.                                                          |
| Banned packages: any SQLite library other than Node's own                               | On      | 1      | Rule `only-the-sqlite-built-into-node`: every package with "sqlite" or "libsql" in its name, and the ORMs and query builders it lists.            |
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
| The copy detector over our code and the sources of T3 Code and Orca      | TRIED-COPY-DETECTOR                                |
| A lint rule against a thrown error across a Host module's border         | TRIED-THROW-RULE                                   |
| GitHub refuses a merge into `main` while a check is red                  | TRIED-GITHUB                                       |

## What a later ticket has to know

- **A new package or module is checked from its first file.** The type check, the linter, the copy detector, Knip and the border rules read `packages/` already. Nothing has to be switched on for the contract or the Host.
- **The folders the border rules name.** The Host's Harness module is `packages/host/src/harness/`, and the Client's state module is `packages/client/src/state/`. A ticket that wants another place changes the rule and its test in the same commit.
- **A new border rule comes with a test** in `tools/borders/borders.test.ts` that shows it refusing one import, written before the rule.
- **A new dependency must be one day old**, and it is used in the same commit, or Knip reports it.
- **Node is pinned in one place:** `devEngines` in the root `package.json`. pnpm downloads that version for this folder and runs every script on it.
- **dependency-cruiser reads TypeScript files with TypeScript 6**, which it gets as a dependency of its own (`pnpm-workspace.yaml`). It cannot use TypeScript 7.0. The entry goes when TypeScript 7.1 is stable.
