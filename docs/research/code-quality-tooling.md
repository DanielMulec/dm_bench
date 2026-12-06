# Research: code-quality tooling for DM Bench (TypeScript 7, Oxc, Electron), as of 2026-12-06

## Summary

Daniel is thinking of **anti-slop** by **Dillon Mulroy** (GitHub `dmmulroy`). It is a set of custom Oxlint rules that you copy into the repo and install with an agent skill. Its own README now recommends **`@cloudflare/oxlint-config`** instead. That preset builds on `@nkzw/oxlint-config`, which ships 12 of anti-slop's 18 generic rules. "tsrs" is a real Oxc project: **`tsrs`**, a Rust port of the TypeScript 7 compiler and language server. Oxlint can use it as a type-aware lint backend in place of the stable `tsgolint`, but tsrs is still a prerelease (`7.1.0-rc.1`, published 2026-12-06).

The recommended stack has these parts:
- **Type checking:** TypeScript 7 (7.0 is stable; 7.1 is at RC).
- **Linting and formatting:** Oxlint with type-aware rules, `oxfmt`, and anti-slop or the Cloudflare preset.
- **Complexity:** cognitive complexity from `eslint-plugin-sonarjs`, loaded through Oxlint's JS plugins.
- **Duplicates and dead code:** `jscpd` for copied code and Knip for unused code.
- **Architecture:** dependency-cruiser for module boundaries and cycles.
- **Tests:** Vitest 5 for unit tests and Playwright for end-to-end tests of the Electron app.
- **Hooks and supply chain:** Lefthook for git hooks, pnpm 11's supply-chain settings, OSV-Scanner and Betterleaks.

Some things cannot be automated, mainly semantic duplication and the quality of comments. Review has to cover them.

---

## Findings

### 1. "Dylan Mulroy's anti-slop"

1. **Claim:** The project is `dmmulroy/anti-slop`, described as "Opinionated Oxlint rules that reject low-evidence and low-signal TypeScript and JavaScript patterns". It is MIT-licensed and was created on 2026-08-12. The author's name is spelled **Dillon** Mulroy. **Sources:** [anti-slop repo](https://github.com/dmmulroy/anti-slop), [Better Stack guide](https://betterstack.com/community/guides/ai/anti-slop-oxlint/) (gives the name "Dillon Mulroy"). **Support:** direct evidence. The spelling comes from the secondary Better Stack source. **Confidence:** high.
2. **Claim:** It is **vendored code, not an npm package**: "There is no official npm package. Copy the rules into your repository". You install it with `npx skills add dmmulroy/anti-slop --skill install-anti-slop` and then ask the coding agent to install it. To install by hand:
   - Copy `src/` to `tools/oxlint/anti-slop/`.
   - Pin `@oxlint/plugins` to the exact Oxlint version.
   - Register the plugin in `oxlint.config.ts` under `jsPlugins: [{ name: "anti-slop", specifier: "./tools/oxlint/anti-slop/index.ts" }]`.

   It works with Oxlint only, because it is an Oxlint JS plugin. **Sources:** [anti-slop README](https://github.com/dmmulroy/anti-slop). **Support:** direct. **Confidence:** high.
3. **Claim:** It has 18 generic rules:
   - `no-array-filter-map`
   - `no-reduce-accumulator-copy`
   - `no-chained-type-assertions`
   - `no-conditional-empty-object-spread`
   - `no-known-value-widening`
   - `no-module-mocking`
   - `no-object-parameters`
   - `no-reflect-apply`
   - `no-reflect-get`
   - `no-runtime-typeof`
   - `no-shape-in-symbol-names`
   - `no-unknown-parameters`
   - `no-unknown-returns`
   - `no-unknown-type-aliases`
   - `no-unsafe-dictionary-type`
   - `no-widen-then-assert`
   - `require-readable-spacing`
   - `require-safety-comment-for-type-assertion`

   It also has 5 opt-in rules for the Effect library. The rules work on the syntax tree and the lexical scope only, "rather than a TypeScript type checker", so they cannot see imported types. **Sources:** [anti-slop README](https://github.com/dmmulroy/anti-slop). **Support:** direct. **Confidence:** high.
4. **Claim:** The README says: "**Prefer `cloudflare/oxlint-config` over anti-slop.** It has adopted most of anti-slop's rules and is actively maintained by Cloudflare and the Vite team." `@cloudflare/oxlint-config` (v0.2.0) extends `@nkzw/oxlint-config` 4.1.0. The nkzw preset ships 12 of anti-slop's generic rules under the `quality/` prefix. The six it does not ship are:
   - `no-module-mocking`
   - `no-runtime-typeof`
   - `no-shape-in-symbol-names`
   - `no-unknown-parameters`
   - `require-readable-spacing`
   - `require-safety-comment-for-type-assertion`

   **Sources:** [anti-slop README](https://github.com/dmmulroy/anti-slop), [cloudflare/oxlint-config](https://github.com/cloudflare/oxlint-config) (`package.json`, `index.js`), [nkzw-tech/oxlint-config](https://github.com/nkzw-tech/oxlint-config) (`index.js`, `quality/`). **Support:** direct for the files. The count of 12 of 18 and the list of six missing rules are my own comparison of the two lists. **Confidence:** high.
5. **Claim:** The Cloudflare preset **turns off** these rules in test files (`*.test.*`, `*.spec.*`, `__tests__/`):
   - `typescript/no-explicit-any`
   - `no-unsafe-argument`
   - `no-unsafe-assignment`
   - `no-unsafe-member-access`
   - `no-non-null-assertion`

   That conflicts with Daniel's "no explicit any" everywhere, so DM Bench has to switch them back on. **Sources:** [cloudflare/oxlint-config README and index.js](https://github.com/cloudflare/oxlint-config). **Support:** direct. Calling it a conflict is my inference. **Confidence:** high.
6. **Claim:** Other projects share the name but are unrelated or derived:
   - `emilioSp/oxlint-anti-slop` and `Fato07/anti-slop` are forks or derivatives.
   - `skew202/antislop` is a multi-language linter for placeholder comments and "slop" text.
   - `miqdadbadjuber/anti-slop` is a set of instructions for an agent.

   None of them is by Mulroy. **Sources:** [emilioSp](https://github.com/emilioSp/oxlint-anti-slop/tree/main), [Fato07](https://github.com/Fato07/anti-slop), [skew202](https://github.com/skew202/antislop), [miqdadbadjuber](https://github.com/miqdadbadjuber/anti-slop) (search summaries only). **Support:** interpretation. **Confidence:** medium. I am confident that `dmmulroy/anti-slop` is the project Daniel means.

### 2. "tsrs" / "tscrs" by Oxc

7. **Claim:** The exact name is **`tsrs`** (repo `oxc-project/tsrs`, npm `tsrs`). It is "a drop-in replacement for the TypeScript 7 compiler and language server, written in Rust", and its goal is 100% conformance. It also ships `tsrs-lint`, which "can replace tsgolint as the backend for Oxlint's type-aware rules". Oxlint 1.92.0 or later uses it automatically once `tsrs` is installed. **Sources:** [tsrs README](https://github.com/oxc-project/tsrs), [Oxlint type-aware docs](https://oxc.rs/docs/guide/usage/linter/type-aware.md). **Support:** direct. **Confidence:** high.
8. **Claim:** tsrs is a **prerelease**. Its latest release is `7.1.0-rc.1`, published 2026-12-06. The README says "We aim to release a stable version against TypeScript 7.1 with 100% conformance". tsrs is based on TypeScript **7.1**; tsgolint is based on TypeScript **7.0** (the Go port). **Sources:** [tsrs release v7.1.0-rc.1](https://github.com/oxc-project/tsrs/releases/tag/v7.1.0-rc.1), [tsrs README](https://github.com/oxc-project/tsrs), [type-aware docs](https://oxc.rs/docs/guide/usage/linter/type-aware.md). **Support:** direct (I also checked this with `source_check`). **Confidence:** high.
9. **Claim:** The Oxc blog (2026-11-17) says tsrs runs type-aware linting "up to 5× the speed of tsgolint v7.0.2007", uses about 70% less memory, and "implements all 61 rules present in tsgolint v7.0.2007". The tsrs compatibility table says 62 out of 62 pinned tsgolint rules. **Sources:** [Faster type-aware linting with tsrs](https://oxc.rs/blog/2026-11-17-faster-type-aware-linting-with-tsrs), [tsrs COMPATIBILITY.md](https://github.com/oxc-project/tsrs/blob/main/docs/COMPATIBILITY.md). **Support:** direct. These are vendor benchmarks that I have not verified myself. **Confidence:** medium for the performance numbers.
10. **Claim:** `tsgolint` is the **stable** backend (stable since 2026-07-22). It is built on the Go implementation of TypeScript 7 and implements 61 of 63 targeted typescript-eslint rules. The two missing ones are `naming-convention` and `prefer-destructuring`. **Sources:** [tsgolint README](https://github.com/oxc-project/tsgolint), [Type-Aware Linting Stable](https://oxc.rs/blog/2026-07-22-type-aware-linting-stable). **Support:** direct. **Confidence:** high.
11. **Claim:** `oxlint --type-check` (or `options.typeCheck`) reports TypeScript errors **only for files Oxlint lints**. To check the whole project, the docs say to run `tsc --noEmit` (or `tsrs --noEmit`) separately. **Sources:** [type-aware docs](https://oxc.rs/docs/guide/usage/linter/type-aware.md), [tsrs README](https://github.com/oxc-project/tsrs). **Support:** direct. **Confidence:** high.

### 3. TypeScript 7

12. **Claim:** TypeScript 7.0 became stable on 2026-07-08. It is the native port written in Go, with typical full-build speedups of 8–12×. TypeScript **7.1 RC** came out on 2026-12-04, and the team expects 7.1 stable "in the next two weeks". **Sources:** [Announcing TypeScript 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/), [Announcing TypeScript 7.1 RC](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-rc/). **Support:** direct. **Confidence:** high.
13. **Claim:** TypeScript 7.0 takes over 6.0's new defaults:
   - `strict: true`, `module: esnext`, and `target` set to the latest stable ES version.
   - `noUncheckedSideEffectImports: true` and `libReplacement: false`.
   - `stableTypeOrdering` is always on.
   - `rootDir` defaults to `./`, and `types` defaults to `[]`.

   It turns options deprecated in 6.0 into hard errors:
   - `target: es5` and `downlevelIteration`.
   - `moduleResolution` set to `node`, `node10` or `classic`.
   - `module` set to `amd`, `umd`, `systemjs` or `none`.
   - `baseUrl`.
   - setting `esModuleInterop`, `allowSyntheticDefaultImports` or `alwaysStrict` to `false`.
   - the `module` keyword for namespaces and `asserts` on imports.

   **Sources:** [TS 7.0 announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/), [TS 6.0 announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/). **Support:** direct. **Confidence:** high.
14. **Claim:** **TypeScript 7.0 ships no programmatic API.** The new API arrives in 7.1, with entry points such as `typescript/sync` and `typescript/async`. Until then, tools that need the API run side by side with `@typescript/typescript6`. **Sources:** [TS 7.0 announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/), [TS 7.1 RC](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-rc/). **Support:** direct. **Confidence:** high.
15. **Claim:** How the surrounding tools support TypeScript 7:
   - **dependency-cruiser** works with TypeScript ≥ 7.1 (since v18.8.0). With 7.0 installed, it "behaves as if there's no TypeScript compiler". [Source: FAQ](https://github.com/sverweij/dependency-cruiser/blob/main/doc/faq.md), [v18.8.0](https://github.com/sverweij/dependency-cruiser/releases/tag/v18.8.0).
   - **Knip v6** parses with `oxc-parser` and `oxc-resolver` instead of the TypeScript API. [Source: Knip v6](https://knip.dev/blog/knip-v6)
   - **Electron Forge** builds its own repository with TypeScript 7 and keeps TypeScript 6 for API use. [Source: forge PR #4322](https://github.com/electron/forge/pull/4322)

   **Support:** direct. **Confidence:** high. *Inference:* Vite, electron-vite and Vitest transpile TypeScript without `tsc`, so TypeScript 7 only matters to them for type checking. I did not confirm this against their docs in this run.
16. **Claim:** The TSConfig reference still documents all the strict options I propose below, including `erasableSyntaxOnly`, `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`. `strict` turns on `alwaysStrict`, `strictNullChecks`, `strictBindCallApply`, `strictBuiltinIteratorReturn`, `strictFunctionTypes`, `strictPropertyInitialization`, `noImplicitAny`, `noImplicitThis` and `useUnknownInCatchVariables`. **Sources:** [TSConfig reference](https://www.typescriptlang.org/tsconfig/). **Support:** direct. *Inference:* these options survive in TypeScript 7 because none of them is on the 6.0/7.0 deprecation lists. **Confidence:** medium-high.

**Proposed strictest compiler options** (my own proposal, built from the sources above):

```jsonc
{
  "compilerOptions": {
    "strict": true,                       // default in TS 7; set explicitly anyway
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noPropertyAccessFromIndexSignature": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "allowUnreachableCode": false,
    "allowUnusedLabels": false,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "erasableSyntaxOnly": true,           // no enums/namespaces/parameter properties; type-strippable
    "noUncheckedSideEffectImports": true, // TS 7 default
    "forceConsistentCasingInFileNames": true,
    "module": "nodenext" /* Host */,      // Client (bundled): "preserve" + "moduleResolution": "bundler"
    "types": ["node"],                    // explicit list; TS 7 defaults to []
    "skipLibCheck": false                 // see open questions
  }
}
```

### 4. Forbidding implicit and explicit `any`

17. **Claim:** `noImplicitAny` alone is not enough. `any` still gets in through explicit annotations, through `JSON.parse`, `.json()`, `Storage` and `Function`, and through dependency types. typescript-eslint recommends the following:
   - `no-explicit-any` for written `any`.
   - The `no-unsafe-*` family, which catches `any` from any source, dependencies included, wherever the value is used: `no-unsafe-argument`, `no-unsafe-assignment`, `no-unsafe-call`, `no-unsafe-member-access` and `no-unsafe-return`.
   - `no-unsafe-function-type` and `use-unknown-in-catch-callback-variable`.
   - `ban-ts-comment`, and reporting unused disable directives.
   - `ts-reset` to turn the `any` in built-in library types into `unknown`.

   **Sources:** [typescript-eslint: Avoiding anys](https://typescript-eslint.io/blog/avoiding-anys). **Support:** direct. **Confidence:** high.
18. **Claim:** Oxlint has all of these rules:
   - `typescript/no-explicit-any`, with the options `fixToUnknown` and `ignoreRestArgs`. It does not need type information.
   - `no-unsafe-function-type`.
   - The type-aware rules (marked 💭): `no-unsafe-argument`, `no-unsafe-assignment`, `no-unsafe-call`, `no-unsafe-member-access`, `no-unsafe-return`, `no-unsafe-type-assertion`, `no-unsafe-enum-comparison`, `no-unsafe-unary-minus`, `no-unsafe-class-instance-assignment` (added in Oxlint 1.95.0) and `use-unknown-in-catch-callback-variable`.

   The nkzw preset sets `options.reportUnusedDisableDirectives: "error"`. **Sources:** [Oxlint rules list](https://oxc.rs/docs/guide/usage/linter/rules), [no-explicit-any](https://oxc.rs/docs/guide/usage/linter/rules/typescript/no-explicit-any), [oxlint CHANGELOG](https://github.com/oxc-project/oxc/blob/main/npm/oxlint/CHANGELOG.md), [nkzw index.js](https://github.com/nkzw-tech/oxlint-config). **Support:** direct. **Confidence:** high.
19. **Claim:** anti-slop adds checks that work without type information:
   - `no-unsafe-dictionary-type` rejects `Record<string, any | unknown | object | {}>`.
   - `no-widen-then-assert` and `no-chained-type-assertions` block "type laundering" such as `as unknown as T`.

   **Sources:** [anti-slop README](https://github.com/dmmulroy/anti-slop). **Support:** direct. **Confidence:** high.

*Inference:* linting cannot remove `any` from a dependency's `.d.ts` files. The `no-unsafe-*` rules flag the places where that `any` reaches DM Bench code. External data should be parsed with a schema validator at the boundary. If enabled, anti-slop's `no-unknown-parameters` and `no-runtime-typeof` push hard toward that.

### 5. Oxlint today

20. **Claim:** Oxlint 1.96.0 was released on 2026-11-30, and 1.94.0 removed the "experimental" label from `typeCheck`. **Sources:** [oxlint CHANGELOG](https://github.com/oxc-project/oxc/blob/main/npm/oxlint/CHANGELOG.md). **Support:** direct. **Confidence:** high.
21. **Claim:** Oxlint has these native size and complexity rules:
   - `complexity` (cyclomatic complexity, default `max` 20, variants `classic` and `modified`; since v1.37.0).
   - `max-lines-per-function` (default 50, options `skipBlankLines`, `skipComments` and `IIFEs`).
   - `max-lines` (default 300).
   - `max-depth`, `max-params` (default 3), `max-statements` (default 10) and `max-nested-callbacks`.

   **There is no native cognitive-complexity rule.** **Sources:** [complexity](https://oxc.rs/docs/guide/usage/linter/rules/eslint/complexity), [max-lines-per-function](https://oxc.rs/docs/guide/usage/linter/rules/eslint/max-lines-per-function), [max-lines](https://oxc.rs/docs/guide/usage/linter/rules/eslint/max-lines), [max-params](https://oxc.rs/docs/guide/usage/linter/rules/eslint/max-params), [max-statements](https://oxc.rs/docs/guide/usage/linter/rules/eslint/max-statements), [rules list](https://oxc.rs/docs/guide/usage/linter/rules) (searching it for "cognitive" finds nothing). **Support:** direct. **Confidence:** high.
22. **Claim:** Oxlint runs ESLint v9+ plugins through `jsPlugins`, but this feature is **still alpha**. Its limits:
   - JS plugins do not support custom file formats or parsers.
   - JS plugins do not support **type-aware lint rules**.
   - Oxlint's conformance tests include `eslint-plugin-sonarjs`.

   **Sources:** [JS Plugins docs](https://oxc.rs/docs/guide/usage/linter/js-plugins), [sonarjs conformance](https://github.com/oxc-project/oxc/blob/main/apps/oxlint/conformance/snapshots/sonarjs.md) (359 of 360 rules fully passing, tested against sonarjs 3.0.6). **Support:** direct. **Confidence:** high.
23. **Claim:** `sonarjs/cognitive-complexity` has a default threshold of 15. It can be loaded through `jsPlugins`. **Sources:** [sonarjs cognitive-complexity doc](https://github.com/SonarSource/eslint-plugin-sonarjs/blob/HEAD/docs/rules/cognitive-complexity.md), [JS Plugins docs](https://oxc.rs/docs/guide/usage/linter/js-plugins). **Support:** direct. *Inference:* the rule needs no type information, so the alpha JS-plugin host can run it. **Confidence:** medium-high.
24. **Claim:** Oxfmt is still **pre-1.0**: 0.81.0 was released on 2026-11-30, with breaking changes. The Q4 2026 plan says "We also aim to release Oxfmt v1.0". A maintainer answered "We hope to do it this quarter". It formats JS, TS, JSON, YAML, Markdown and more, and sorts imports. **Sources:** [oxfmt CHANGELOG](https://github.com/oxc-project/oxc/blob/main/apps/oxfmt/CHANGELOG.md), [Q4 plan #28275](https://github.com/oxc-project/oxc/issues/28275), [issue #28339](https://github.com/oxc-project/oxc/issues/28339), [Oxfmt docs](https://oxc.rs/docs/guide/usage/formatter). **Support:** direct. **Confidence:** high.
25. **Claim:** What Oxlint cannot do alone, and what fills each gap:
   - **Cognitive complexity:** use sonarjs through `jsPlugins`.
   - **Full-project type check:** run `tsc` or `tsrs --noEmit`.
   - **The two missing type-aware rules** (`naming-convention`, `prefer-destructuring`): no Oxlint alternative.
   - **Custom type-aware rules in JS plugins:** not supported.
   - **Copy and clone detection:** use `jscpd`.
   - **Unused files, exports and dependencies across the project:** use Knip.
   - **Declarative architecture rules:** only `no-restricted-imports` is native; use dependency-cruiser for real rules.
   - **Bulk suppressions:** still being stabilised in Q4 2026.

   **Sources:** findings 10, 11, 21, 22, [Q4 plan](https://github.com/oxc-project/oxc/issues/28275). **Support:** interpretation. **Confidence:** medium-high.

### 6. Thresholds: what the sources say

| Metric | Tool default | Other documented reference | Source |
|---|---|---|---|
| Cyclomatic complexity per function | ESLint/Oxlint `complexity`: **20** | `sonarjs/cyclomatic-complexity` default **10**. NIST SP 500-235 recommends limiting it to **10** | [ESLint](https://eslint.org/docs/latest/rules/complexity), [Oxlint](https://oxc.rs/docs/guide/usage/linter/rules/eslint/complexity), [sonarjs doc](https://cdn.jsdelivr.net/npm/eslint-plugin-sonarjs@4.0.3/docs/cyclomatic-complexity.md), [NIST SP 500-235](https://nvlpubs.nist.gov/nistpubs/legacy/sp/nistspecialpublication500-235.pdf) |
| Cognitive complexity per function | `sonarjs/cognitive-complexity`: **15** | Biome `noExcessiveCognitiveComplexity`: **15** | [sonarjs](https://github.com/SonarSource/eslint-plugin-sonarjs/blob/HEAD/docs/rules/cognitive-complexity.md), [Biome](https://biomejs.dev/linter/rules/no-excessive-cognitive-complexity/) |
| Function length | Oxlint/ESLint `max-lines-per-function`: **50** (counts blank lines and comments unless told to skip them) | `sonarjs/max-lines-per-function`: **200** | [Oxlint](https://oxc.rs/docs/guide/usage/linter/rules/eslint/max-lines-per-function), [sonarjs](https://cdn.jsdelivr.net/npm/eslint-plugin-sonarjs@4.0.3/docs/max-lines-per-function.md) |
| File length | Oxlint `max-lines`: **300** | The Oxlint docs say "Recommendations usually range from 100 to 500 lines" | [Oxlint max-lines](https://oxc.rs/docs/guide/usage/linter/rules/eslint/max-lines) |
| Nesting depth | `max-depth`: **4** (config section) | the same page's examples say "default `{ "max": 3 }`" | [Oxlint max-depth](https://oxc.rs/docs/guide/usage/linter/rules/eslint/max-depth) |
| Parameters / statements | `max-params` **3**, `max-statements` **10** | n/a | [max-params](https://oxc.rs/docs/guide/usage/linter/rules/eslint/max-params), [max-statements](https://oxc.rs/docs/guide/usage/linter/rules/eslint/max-statements) |
| Copied code | jscpd `--min-tokens` **50**, `--min-lines` **5**, mode `mild`. There is no default failure `threshold` | n/a | [jscpd v5 docs](https://github.com/kucherenko/jscpd/blob/master/docs/rust.md) |

*Inference (my proposal):* use **cyclomatic 10** (agrees with NIST and Sonar), **cognitive 10** (stricter than Sonar's 15, because Daniel asks for "low"), function length 50 counting code lines only, file length 300, depth 3, parameters 3 and statements 10. This repo's rule is "Checks only get stricter", so whatever numbers we start with become the loosest values allowed without Daniel's approval. Starting values therefore need Daniel's sign-off.

### 7. Duplicate, semantic duplicate and dead code

26. **Claim:** **jscpd v5** (latest 5.4.3, released 2026-11-08) is now a Rust binary that reads the same `.jscpd.json` as before. It finds:
   - exact clones;
   - clones that differ only in names or literals (Type-2, `--ignore-identifiers`, `--ignore-literals`);
   - near-miss clones with a few edited lines (Type-3, `--max-gap-lines`);
   - structurally similar functions (`--similarity`, default ratio 0.8).

   It also outputs SARIF reports, can fail CI against a baseline (`--baseline` and `--fail-on-new-clones`), and has a GitHub Action (`kucherenko/jscpd@v5` with `threshold`). **Sources:** [jscpd repo](https://github.com/kucherenko/jscpd), [docs/rust.md](https://github.com/kucherenko/jscpd/blob/master/docs/rust.md), [v5.4.3](https://github.com/kucherenko/jscpd/releases/tag/v5.4.3). **Support:** direct. **Confidence:** high.
27. **Claim:** For **semantic duplication** (Type-4), the tool is `jscpd --semantic`. It is experimental, available since 5.3.3, and uses a local CodeRankEmbed model (548 MB) to find "functions that do the same job with different code". The jscpd docs say: "While the mode is experimental, keep it out of the step that fails the build on duplication and run it as a report of its own." It also reports related code that is not duplicated, such as a client function and the server endpoint it calls. **Sources:** [jscpd semantic clones guide](https://jscpd.dev/guides/semantic-clones). **Support:** direct. **Confidence:** high. Third-party alternatives exist (`semdup`, `slopo`, `similarity-ts`), but I only saw them in search summaries. Confidence in them is low.
28. **Claim:** **Knip** (6.52.0, released 2026-12-05) finds unused files, exports and dependencies. v6 uses the Oxc parser and resolver. **Sources:** [knip npm](https://www.npmjs.com/package/knip), [Knip v6](https://knip.dev/blog/knip-v6). **Support:** direct. **Confidence:** high. TypeScript's `noUnusedLocals` and `noUnusedParameters` and Oxlint's `no-unused-vars` cover unused code inside a single file.

*What cannot be automated (inference):*
- Deciding whether two pieces of code really do "the same job in different ways". Semantic tools only propose candidates, and the jscpd docs warn about false pairs.
- Deciding whether an abstraction belongs to one concept.
- Deciding whether a comment explains *why*.
- Deciding whether names match the domain vocabulary.

Mitigation: use `GLOSSARY.md`, ADRs, and a review checklist item "does this already exist?". Agents can use jscpd's MCP server `check_duplication` tool to search for existing code before writing new code. [Source](https://jscpd.dev/guides/semantic-clones)

### 8. What else belongs in a current setup

| Need | Leading tool now | Why it earns its place | Source |
|---|---|---|---|
| Host/Client boundaries and cycles | **dependency-cruiser** (v18.9.0) with `forbidden` path rules and `no-circular`; works with TS ≥ 7.1 | Rules are declared once (for example "client may not import from host's internals"), with reports and graphs. Oxlint's `import/no-cycle` and `no-restricted-imports` are a cheap first layer. `eslint-plugin-boundaries` also runs under Oxlint's `jsPlugins` | [faq](https://github.com/sverweij/dependency-cruiser/blob/main/doc/faq.md), [releases](https://github.com/sverweij/dependency-cruiser/releases), [Oxlint rules](https://oxc.rs/docs/guide/usage/linter/rules), [JS Boundaries Oxlint guide](https://www.jsboundaries.dev/docs/guides/oxlint-integration/) |
| Unit tests and coverage | **Vitest 5** (5.0 released 2026-09-03, 5.1 released 2026-11-02) with the `v8` coverage provider and `coverage.thresholds` (including `perFile`) | Uses the same Vite transform as the app. Vitest 5 fails when async assertions are not awaited and defaults `clearMocks: true`. Needs Node ≥ 22.12 | [Vitest 5](https://vitest.dev/blog/vitest-5) |
| Tests that actually assert something | **StrykerJS** 10.1 with `@stryker-mutator/vitest-runner` (optional) | Mutation testing catches agent-written tests that assert nothing (my inference) | [vitest-runner npm](https://www.npmjs.com/package/@stryker-mutator/vitest-runner) |
| Electron end-to-end tests | **Playwright `_electron.launch()`** | Drives the real main process and windows. Still "experimental" in Playwright | [Playwright Electron](https://playwright.dev/docs/api/class-electron) |
| Electron build | **electron-vite 6** (Vite 8 and Rolldown) or **Electron Forge 8** with `@electron-forge/plugin-vite` (now stable) | Both are on Vite 8. Forge is maintained by the Electron org | [electron-vite releases](https://github.com/alex8088/electron-vite/releases), [Forge v8.0.1](https://github.com/electron/forge/releases/tag/v8.0.1) |
| Electron security | **Electron security checklist** plus **`@electron/fuses`** | Keep `contextIsolation` and `sandbox` on and `nodeIntegration` off, set a CSP, validate IPC `sender`, prefer custom protocols over `file://`, and flip fuses (checklist item 19) | [Electron security](https://www.electronjs.org/docs/latest/tutorial/security) |
| Pre-commit hooks | **Lefthook** (v2.3.1, released 2026-12-04) | A Go binary that runs jobs in parallel on staged files. Fast enough to run format, lint and type checks on every commit | [lefthook releases](https://github.com/evilmartians/lefthook/releases) |
| Supply chain | **pnpm 11** with `minimumReleaseAge` (default 1440 minutes), `trustPolicy: no-downgrade`, `allowBuilds` with `strictDepBuilds`, and `blockExoticSubdeps` | Blocks the usual malware paths: brand-new releases, postinstall scripts, and downgrades in trust or provenance | [pnpm supply-chain](https://pnpm.io/supply-chain-security), [pnpm 11](https://pnpm.io/blog/releases/11.0) |
| Known vulnerabilities | **OSV-Scanner** (v2.x) | Scans `pnpm-lock.yaml` against OSV. pnpm warns that tools reading only the first document of its two-document lockfile wrongly report "no dependencies" | [OSV-Scanner lockfiles](https://github.com/google/osv-scanner/blob/main/docs/supported_languages_and_lockfiles.md), [pnpm](https://pnpm.io/supply-chain-security) |
| Malware at install time (optional) | **Socket Firewall Free** (`sfw pnpm install`) | Blocks confirmed malware with no API key | [Socket docs](https://docs.socket.dev/docs/socket-firewall-free) |
| Secret scanning | **Betterleaks** (from the author of Gitleaks; v2.0 is at RC) or **Gitleaks** (described as feature-complete) | Can run as a pre-commit hook and over the whole history in CI | [Aikido announcement](https://www.aikido.dev/blog/betterleaks-gitleaks-successor), [betterleaks releases](https://github.com/betterleaks/betterleaks/releases) |
| CI workflow security | **zizmor** | Static analysis of GitHub Actions workflows | [zizmor docs](https://docs.zizmor.sh/) |
| One command for everything (alternative) | **Vite+** (`vp check` runs Oxfmt, Oxlint and tsrs type checks) | Combines format, lint and type check in one pass. The Cloudflare and nkzw presets both ship Vite+ entry points | [Vite+ check](https://viteplus.dev/guide/check), [vite-plus repo](https://github.com/voidzero-dev/vite-plus/) |

---

## Recommended toolchain

| Need | Tool | Exact rule / setting | Threshold |
|---|---|---|---|
| Type checking | `typescript` 7.0.x (move to 7.1 when it goes stable) | `tsc --noEmit -p` per project, plus the tsconfig above | 0 errors |
| Type-aware lint backend | `tsrs` (Daniel's choice; prerelease), with `oxlint-tsgolint@7` as the stable fallback | `options: { typeAware: true, typeCheck: true }` | n/a |
| Linter | `oxlint` (≥ 1.96), exact version pinned | `options.reportUnusedDisableDirectives: "error"`; all rules at `"error"` | 0 warnings |
| No `any` | Oxlint | `typescript/no-explicit-any`, `no-unsafe-{argument,assignment,call,member-access,return,type-assertion,function-type}`, `use-unknown-in-catch-callback-variable`, `ban-ts-comment`. **No test-file exemptions** | error everywhere |
| Anti-slop | `@cloudflare/oxlint-config` **plus** vendored anti-slop for the 6 rules it lacks, **or** anti-slop alone | `anti-slop/*` rules at `"error"` | n/a |
| Cyclomatic complexity | Oxlint | `complexity: ["error", { max: 10 }]` | 10 |
| Cognitive complexity | `eslint-plugin-sonarjs` through `jsPlugins` | `sonarjs/cognitive-complexity: ["error", 10]` | 10 (Sonar default 15) |
| Function and file size | Oxlint | `max-lines-per-function` {max 50, skipBlankLines, skipComments}; `max-lines` {max 300, skipBlankLines, skipComments}; `max-depth` 3; `max-params` 3; `max-statements` 10 | as listed |
| Formatting | `oxfmt` (0.x, exact version pinned) | `oxfmt --check` in CI | 0 diffs |
| Copied code | `jscpd` 5 | `.jscpd.json`: `minTokens` 50, `minLines` 5, `threshold` 0, plus `--ignore-identifiers` and `--similarity` | 0 clones |
| Semantic duplicates | `jscpd --semantic` | report only, not a gate (per the jscpd docs) | review |
| Dead code | `knip` 6 + `noUnusedLocals`/`noUnusedParameters` | `knip` in CI | 0 issues |
| Boundaries and cycles | `dependency-cruiser` 18 (needs TS ≥ 7.1) + Oxlint `import/no-cycle`, `no-restricted-imports` | forbid `client → host/**` and `host → client/**` except a shared contract package; `no-circular` | 0 violations |
| Tests and coverage | Vitest 5 + `@vitest/coverage-v8` | `coverage.thresholds` | no official recommendation; Daniel decides |
| End-to-end tests | `@playwright/test` `_electron` | smoke tests on the packaged app | must pass |
| Hooks | Lefthook | pre-commit: oxfmt, oxlint, jscpd on staged files; pre-push: full check | n/a |
| Supply chain | pnpm 11, OSV-Scanner | `minimumReleaseAge`, `trustPolicy: no-downgrade`, `allowBuilds` allowlist | 0 known vulnerabilities at the chosen severity |
| Secrets | Betterleaks (or Gitleaks) | pre-commit + CI | 0 findings |
| Electron hardening | Electron checklist + `@electron/fuses` | `contextIsolation`, `sandbox`, CSP, IPC sender validation | review checklist |

---

## Contradictions

- **The author's name:** the task says "Dylan Mulroy"; the sources say **Dillon** Mulroy (`dmmulroy`). [Better Stack](https://betterstack.com/community/guides/ai/anti-slop-oxlint/)
- **How much of anti-slop the Cloudflare preset covers:** the anti-slop README says the Cloudflare preset "adopted most of anti-slop's rules". It does so only through the nkzw `quality/*` plugin, which has 12 of 18 generic rules; `@cloudflare/oxlint-config`'s own `index.js` adds none. [anti-slop](https://github.com/dmmulroy/anti-slop), [nkzw](https://github.com/nkzw-tech/oxlint-config)
- **Type-aware rule counts differ between sources:**
  - Oxlint docs: "60 of the 62".
  - tsgolint README: "61 of the 63".
  - July stable blog post: "59 of 61".
  - tsrs blog: "all 61 rules present in tsgolint v7.0.2007".
  - tsrs compatibility table: "62/62 pinned tsgolint rules".

  These look like counts taken at different times, not real disagreements. [docs](https://oxc.rs/docs/guide/usage/linter/type-aware.md), [tsgolint](https://github.com/oxc-project/tsgolint), [tsrs compat](https://github.com/oxc-project/tsrs/blob/main/docs/COMPATIBILITY.md)
- **Oxlint `max-depth` default:** the examples on its docs page say "default `{ "max": 3 }`", while the configuration section on the same page says `default: 4`. ESLint's default is 4. [Oxlint max-depth](https://oxc.rs/docs/guide/usage/linter/rules/eslint/max-depth)
- **tsrs npm tags:** STATUS.md says 7.1.0 prereleases publish under `next` (for `beta.tsrs2`) and later under `latest` (`beta.tsrs3`), while the README says "Releases publish to npm's `latest` tag". [STATUS.md](https://github.com/oxc-project/tsrs/blob/main/docs/STATUS.md)
- **sonarjs versions:** Oxlint's sonarjs conformance was tested against sonarjs 3.0.6, but npm already has eslint-plugin-sonarjs 4.x ([unpkg 4.2.x](https://app.unpkg.com/eslint-plugin-sonarjs@4.2.0/files/types/S1541/meta.d.ts)). It is not confirmed that 4.x runs under Oxlint.

## Missing evidence

- I did not find a first-party date for Vite+ 1.0 (the "2026-09-28" date comes from a search summary only).
- No official coverage-threshold recommendation from Vitest; any number is a policy choice.
- No primary statement from electron-vite, Vite or Vitest about TypeScript 7 specifically. The claim that they don't use `tsc` to transpile is my inference.
- dependency-cruiser with TypeScript 7.0.x: does a 7.1 RC or stable need to be installed, or a TypeScript 6 alias? The FAQ only says 7.0 "behaves as if there's no TypeScript compiler".
- I did not test `skipLibCheck: false` under TypeScript 7 with Electron's and Node's type packages. CHANGES.md notes that TypeScript 7 reports more declaration conflicts in this area. [CHANGES.md](https://github.com/microsoft/typescript-go/blob/main/CHANGES.md)
- Whether the six anti-slop rules missing from the Cloudflare preset clash with DM Bench's plans. For example, `no-module-mocking` bans `vi.mock`, and `no-runtime-typeof` requires schema parsing.
- `oxlint-plugin-complexity` (third-party, offers both cyclomatic and cognitive complexity) was not evaluated beyond a search summary.

## Sources

**Kept**
- dmmulroy/anti-slop (https://github.com/dmmulroy/anti-slop): primary source for item 1.
- cloudflare/oxlint-config (https://github.com/cloudflare/oxlint-config): the preset anti-slop now recommends, including its test-file `any` exemptions.
- nkzw-tech/oxlint-config (https://github.com/nkzw-tech/oxlint-config): where the anti-slop rules actually live.
- oxc-project/tsrs README, STATUS and COMPATIBILITY (https://github.com/oxc-project/tsrs): what tsrs is and its release status.
- Oxc blog posts on tsrs (https://oxc.rs/blog/2026-11-17-faster-type-aware-linting-with-tsrs) and type-aware stable (https://oxc.rs/blog/2026-07-22-type-aware-linting-stable).
- Oxlint docs: type-aware, js-plugins, rules list, individual rule pages, and the CHANGELOG.
- oxc-project/tsgolint (https://github.com/oxc-project/tsgolint): rule coverage.
- TypeScript 7.0, 7.1 RC and 6.0 announcements; TSConfig reference; typescript-go CHANGES.md.
- typescript-eslint "Avoiding anys" (https://typescript-eslint.io/blog/avoiding-anys).
- ESLint complexity, sonarjs rule docs, Biome rule doc, NIST SP 500-235: threshold sources.
- jscpd repo, docs/rust.md and semantic guide: duplicate detection.
- Knip v6 blog and npm; dependency-cruiser FAQ and releases; Vitest 5 blog; Playwright Electron API; Electron security checklist; Forge v8 and electron-vite releases; pnpm supply-chain docs; OSV-Scanner docs; Betterleaks; Lefthook releases; zizmor docs; Vite+ check guide.

**Rejected / deprioritized**
- DeepWiki, gitgenius, githot and similar mirrors: they only repeat primary sources.
- Reddit threads: anecdotal.
- Husky vs Lefthook comparison blogs (techloghub, heydeer): secondary; used only as background.
- Ultracite docs: a third-party preset, not needed.
- cybedefend and ondelva secret-scanning roundups: secondary; I kept the vendor and repo sources instead.

## Next steps

1. Ask Daniel to settle the open questions below, especially the starting thresholds, because the repo's "checks only get stricter" rule turns them into permanent floors.
2. Spike: in an empty repo with TypeScript 7.0.x + `tsrs@7.1.0-rc.1` + Oxlint 1.96 + the Cloudflare preset + anti-slop + `eslint-plugin-sonarjs` through `jsPlugins`, run `oxlint --type-aware --type-check`. Confirm that sonarjs 4.x loads and that tsrs's results match tsgolint's.
3. Recheck around 2026-12-20 whether TypeScript 7.1 stable, tsrs 7.1.0 and Oxfmt 1.0 have shipped. All three would remove a "prerelease" caveat.

## Open questions I could not settle

1. **tsrs (prerelease) or tsgolint (stable) as the type-aware backend on day one?** Daniel named tsrs. The Cloudflare and nkzw presets now assume tsrs.
2. **TypeScript 7.0.x stable now, or 7.1 RC → 7.1 stable?** 7.1 lines up with tsrs and dependency-cruiser.
3. **Cloudflare preset + 6 vendored anti-slop rules, or full anti-slop alone?** Also: should `no-module-mocking` and `no-runtime-typeof` be enabled? They imply design choices about schema validation and dependency seams.
4. **Starting thresholds:** cognitive 10 or 15? `max-statements` 10? Function length counting comments or not?
5. **`skipLibCheck`:** `false` is the strictest setting, but it may break on Electron's and Node's type packages under TypeScript 7.
6. **Vite+ (`vp check`) as the single runner, or the individual tools wired up with Lefthook?**
7. **Coverage thresholds:** what numbers, and per-file or global?
8. **Electron build tool:** electron-vite 6 or Electron Forge 8 with plugin-vite?
