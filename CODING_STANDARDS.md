# Coding standards

These are the standards code in this repository is reviewed against. Daniel set them on 2026-12-06. Tooling enforces as many as it can; the rest are judged in review.

## Checks only get stricter

A check or rule is loosened, disabled or worked around only with Daniel's explicit go-ahead, and the reason is recorded next to the change. Code that fails a check is fixed to satisfy it.

## Enforced by tooling

Every check below runs before each commit and in CI, and nothing is merged while one is red. The exact rule names and settings live in the tool configuration; the reasoning is in `docs/research/code-quality-tooling.md`.

- **Types.** TypeScript 7, stable release, in its strictest configuration, checked across the whole project with zero errors.
- **No `any`.** The compiler forbids implicit `any`. Oxlint forbids explicit `any` and every unsafe use of an `any` value. Test files get no exemption.
- **Linter.** Oxlint with every rule as an error and zero warnings. `tsrs` from the Oxc project is the backend for the type-aware rules; `tsgolint` replaces it if `tsrs` misbehaves, which changes no rule.
- **anti-slop.** All 18 rules of `dmmulroy/anti-slop` by Dillon Mulroy, copied into the repository.
- **Formatter.** `oxfmt`.
- **Copied code.** `jscpd`, with zero clones allowed.
- **Unused code.** Knip, with zero unused files, exports or dependencies.
- **Boundaries.** dependency-cruiser. The Host and the Client import each other only through their shared contract, only the Host's Harness module imports the Claude Code SDK (`@anthropic-ai/claude-agent-sdk`), and there are no circular imports.
- **Tests.** Vitest, with at least 90% of the Host's code covered. The Host's stress test is written with fast-check. Playwright drives the real Electron window for end-to-end tests.
- **Speed.** The limits for how fast the Bench reacts are in the Milestone 1 spec. Playwright checks them in the real Electron window with the processor slowed to half speed.
- **Dependencies.** No newly published package versions, and a scan for known vulnerabilities.
- **Secrets.** Secret scanning before each commit and in CI.
- **Electron.** Each item of the Electron security checklist is measured switched on against switched off in the running app. An item is applied when it has no measurable cost. An item that makes the app slower is left out, and the measurement is recorded with it. Daniel set this on 2026-12-09: security must not make the Bench slower.

### Limits

| What | Limit |
|---|---|
| Cyclomatic complexity per function | 10 |
| Cognitive complexity per function | 10 |
| Lines per function | 50 |
| Lines per file | 300 |
| Nesting depth | 3 |
| Parameters per function | 3 |

Line counts leave out blank lines and comments.

### Asking for a loosening

**Ask Daniel first, then do.** A rule or check is switched off, loosened or worked around only after Daniel's go-ahead for that one case. This holds for the configuration, and it holds for a comment in the code that switches a rule off. No kind of rule is approved in advance. A change that is made first and reported afterwards breaks this standard.

A request shows Daniel the concrete code, the version that satisfies the check, and why that version is worse. Where no code can satisfy the check, the request shows why. Each request names the possible solutions and recommends one.

When Daniel has answered at least three requests of the same kind in the same way and for the same reason, the agent may propose a general rule for that kind, with those cases as evidence. The general rule holds only after Daniel's yes.

## Judged in review

- **Readable by a human first.** A person new to the file can follow it top to bottom. Names say what a thing is for.
- **Comments a human can read.** A comment is a full sentence that explains why the code is the way it is. It does not restate what the code already says.
- **One way to do each thing.** When two places do the same job in different ways, they are merged into one shared helper. Before writing a helper, look for an existing one.
- **Measured, not assumed.** A choice between tools or libraries that affects the running app is decided by a probe that measures the running app.
- **The glossary's words.** Code names a concept of the Bench by its term in `GLOSSARY.md`, and not by a word the glossary lists under "Avoid".
- **One job per module.** A module does one job, and its name says which.
- **Claude Code in named places.** Code that knows Claude Code sits in the Host's Harness module, or in a part that is named for it. General code works with the contract's items and never with Claude Code's own message shapes.
- **Asked, not written down.** What Claude Code can report at run time is asked from it and never hard-coded: its slash commands, its skills and its Models. A feature of Claude Code is checked for before it is used.
- **Our own code.** No code is taken from T3 Code or Orca (ADR 0001), and none is carried over from a spike or a probe. Their designs are a reference.
- **Growth is stated.** For every loop over data that grows with a Session, the review says how its cost grows; code on the path of a speed limit of the spec has a growth test that counts its work (`packages/host/test/view-growth.test.ts` is the first).

### In the Host

- **Failures as typed results.** A failure crosses a module border as a typed result.
- **One place starts background work.** Background work starts in exactly one place, and that place owns its failures.
- **The table changes with the code.** A change to what the Host does on an event changes the lifecycle table in the same commit.

### In tests

- **From the outside.** A test acts on a part through its public interface and checks what a user or a Client could observe. A test of the Host acts as a Client or as the stand-in for Claude Code, and does not reach into the Host's internals.
- **Recordings are real.** A replay of Claude Code comes from a recorded real run and is never written by hand.
- **A found failure stays.** Each failure the stress test finds is kept as a test of its own.

### In the Client's components

- **Tokens in one file.** A colour, a font, a spacing step or a corner radius in a component comes from a design token in `tokens.css`.
- **Copied components are rewritten.** A component copied from shadcn/ui is rewritten until it passes every check before it is used.
