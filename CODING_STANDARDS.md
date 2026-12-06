# Coding standards

These are the standards code in this repository is reviewed against. Daniel set them on 2026-12-06. Tooling enforces as many as it can; the rest are judged in review.

## Checks only get stricter

A check or rule is loosened, disabled or worked around only with Daniel's explicit go-ahead, and the reason is recorded next to the change. Code that fails a check is fixed to satisfy it.

## Enforced by tooling

The toolchain ticket sets the exact tools, rules and thresholds, from `docs/research/code-quality-tooling.md`. These are required:

- **TypeScript 7**, in its strictest configuration.
- **No implicit `any` and no explicit `any`.**
- **Oxlint** as the linter.
- **anti-slop** by Dillon Mulroy (`dmmulroy/anti-slop`), all of its rules.
- **tsrs** from the Oxc project as the backend for Oxlint's type-aware rules.
- **Low cognitive complexity** per function.
- **Low cyclomatic complexity** per function.
- **Limits on length** per function and per file.
- **No duplicate code.**

## Judged in review

- **Readable by a human first.** A person new to the file can follow it top to bottom. Names say what a thing is for.
- **Comments a human can read.** A comment is a full sentence that explains why the code is the way it is. It does not restate what the code already says.
- **One way to do each thing.** When two places do the same job in different ways, they are merged into one shared helper. Before writing a helper, look for an existing one.
