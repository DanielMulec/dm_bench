# Copied from dmmulroy/anti-slop

Source: [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) by Dillon Mulroy, commit `63dbb09f73438e550a6991dc6d778f979ffbf183` (20 November 2026), MIT licence (`LICENSE` beside this file).

Copied: `src/index.ts`, `src/rules/`, `src/shared/` and `src/vendor/`. These are the 18 generic rules that `CODING_STANDARDS.md` names.

Changed, so that the copy passes our type check, which is stricter than upstream's:

- `rules/no-runtime-typeof.ts`: `option.allowInTypeGuards` is read as `option["allowInTypeGuards"]` (`noPropertyAccessFromIndexSignature`).
- `shared/dictionary-types.ts`: `unsafeMembers[0]` is returned as `unsafeMembers[0] ?? null` (`noUncheckedIndexedAccess`).

Left out: the five rules for the Effect library (`src/effect/`), because the Bench does not use Effect (ADR 0009), and the rules' own test files, which upstream runs with `tsx`.

`@oxlint/plugins` in the root `package.json` must have exactly the version of `oxlint`.
