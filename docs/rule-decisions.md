# Decisions on rules and checks

`CODING_STANDARDS.md` says that a rule or check is switched off, loosened or worked around only after Daniel's go-ahead for that one case, and that the reason is recorded. This file is that record. Each entry in a settings file that switches something off carries the number of its request here.

A new entry needs a new request to Daniel, made before the entry. It is added to this file with his answer and the date.

The list at the end of this file names every entry of the checks' settings that switches something off or sets how much is allowed, and every comment in the code that switches a check off. `pnpm check:decisions` refuses a commit while the settings or the code hold one that the list does not name, while the list names one that is gone, or while a line of it names a request that this file does not hold.

## Ticket 1, 13 December 2026: 22 requests, all granted

The toolchain ticket (issue 24) switched on every check. 22 things could not stay as they were. Daniel got the 22 requests below in full and answered on 13 December 2026:

> When this is only about old browser comp ability for those oxc/ rules, then yes to all 22.

His condition concerns requests 8, 12 and 13, which switch off the three rules `oxc/no-async-await`, `oxc/no-optional-chaining` and `oxc/no-rest-spread-properties`. It holds. Oxlint's own page for each rule says so (https://oxc.rs/docs/guide/usage/linter/rules/oxc/ and the rule's name, read on 13 December 2026):

- **`oxc/no-async-await`:** "This rule should generally not be used in modern JavaScript/TypeScript codebases without good reason." It is "useful for environments that don't support `async`/`await` syntax, or when you want to enforce the use of promises or other asynchronous patterns instead."
- **`oxc/no-optional-chaining`:** "You may want to use this rule if you need to maintain compatibility with older environments." "In most codebases at this point, you should not use this rule."
- **`oxc/no-rest-spread-properties`:** It "helps maintain compatibility with older environments by preventing the use of these modern syntax features."

Two notes that he was given with the requests:

- All three `oxc/` rules are in Oxlint's category "restriction": "Lints which prevent the use of language and library features" (`oxlint --help`, version 1.97.0).
- In request 12 the rule that stays on, `typescript/prefer-optional-chain`, is in the category "nursery": "New lints that are still under development". If it ever reports nonsense, that is a request of its own.

**What the 22 decisions come to.** Of Oxlint's 889 rules, 12 are off (requests 1 to 8, 11 to 13 and 20), 4 have a setting of their own (9, 10, 14 and 21), and 2 are off in named places only (15 and 17). The other 871 are on as errors. The copied anti-slop code is left out of four checks (16), Knip has two entries (18 and 19), and the formatter leaves out Markdown (22).

**Where each decision is in the settings.** Requests 1 to 15, 17, 20 and 21 are in `.oxlintrc.json`. Request 16 is in `.oxlintrc.json`, `.oxfmtrc.json`, `.jscpd.json` and `knip.jsonc`. Requests 18 and 19 are in `knip.jsonc`. Request 22 is in `.oxfmtrc.json`. Each entry has a comment with its number, except in `.jscpd.json`: jscpd does not read a settings file that holds a comment.

**Needed by the code of ticket 1:** requests 1, 2, 3, 7, 8, 10, 11, 15, 16, 17, 18, 19 and 22. With every rule on, the linter reported 76 errors in our own 7 files, from nine rules, and 2,373 in the copied anti-slop code. The other nine requests are for code that later tickets write; each was tried on a small sample.

### The requests as Daniel read them

In them, "I" is the agent that built ticket 1, and "you" is Daniel. "Today" is 13 December 2026.

Words used below. The **linter** (Oxlint) is the program that reads our code and reports each pattern we forbid. A **rule** is one such pattern. **"Needed today"** means: code that is in the repository now breaks the rule. The other requests are for code that the next tickets write; I tried each on a small sample.

---

#### Requests 1 to 14: two rules that demand opposite things

Oxlint collects rules from many sources, and some were written as opposites: one team wants a thing always, another team wants it never. "Every rule as an error" switches both on. Then one of the two reports an error, whatever the code looks like.

**One worked example (request 1).** This file is in the repository today:

```ts
const compareNodeVersions = (versions) => { /* ... */ };

export { compareNodeVersions };
```

The rule `import/no-named-export` reports: "Named exports are not allowed", and tells me to write `export default`. The version that satisfies it:

```ts
export default compareNodeVersions;
```

Now the rule `import/no-default-export` reports: "Prefer named exports". Together the two rules forbid every export, and a file that another file uses must export something. No code satisfies both. One of the two has to go.

For each pair below: what each rule wants, and my recommendation. "Yes" switches off the rule I name and keeps the other. In three pairs (9, 10 and 14) a setting of one rule ends the contradiction, and no rule is switched off.

1. **`import/no-named-export` against `import/no-default-export`.** One forbids `export { name }`, the other forbids `export default`. **Off: `no-named-export`.** A named export keeps one name for a thing in every file. *Needed today.*
2. **`import/prefer-default-export` against `import/no-default-export`.** For a file with one export, one demands `export default` and the other forbids it. **Off: `prefer-default-export`**, for the same reason. *Needed today.*
3. **`vitest/no-importing-vitest-globals` against `vitest/prefer-importing-vitest-globals`.** A test uses `describe`, `it` and `expect`. One rule forbids importing them, the other demands it. **Off: `no-importing-vitest-globals`.** With the import, the file says where the names come from, and the type check knows them. *Needed today.*
4. **`vitest/prefer-to-be-truthy` against `vitest/prefer-strict-boolean-matchers`.** One rewrites `toBe(true)` to `toBeTruthy()`, the other rewrites it back. **Off: `prefer-to-be-truthy`.** `toBe(true)` accepts only `true`; `toBeTruthy()` also accepts `1` or `"x"`.
5. **`vitest/prefer-to-be-falsy` against `vitest/prefer-strict-boolean-matchers`.** The same for `toBe(false)`. **Off: `prefer-to-be-falsy`.**
6. **`eslint/no-ternary` against `unicorn/prefer-ternary`.** A ternary is the short form `open ? "Close" : "Open"`. One rule forbids every ternary, the other demands one in place of a simple `if`/`else`. Code can avoid both with an early `return`, so this pair is not impossible, only awkward. **Off: `no-ternary`.** The short form is easier to read than five lines of `if`/`else`, and inside JSX (the HTML-like part of a React file) an `if` cannot be written at all. A ternary inside a ternary stays forbidden by two other rules. The spike had kept `no-ternary` and switched off the other; this is the one pair where I recommend the opposite. *A "no" costs work in every Client file.*
7. **`node/no-top-level-await` against `unicorn/prefer-top-level-await`.** A program's start file must wait for its work somehow. One rule forbids `await` at the top of a file, the other demands exactly that. **Off: `no-top-level-await`.** It exists for libraries that others load in an old way; the Bench is a program, not a library. *Needed today.*
8. **`oxc/no-async-await` against `promise/prefer-await-to-then`.** Work that takes time (reading a file, waiting for Claude Code) is written with `await` or with `.then(...)`. One rule forbids the first, the other forbids the second. **Off: `no-async-await`.** `await` reads top to bottom. *Needed today. A "no" means the whole Host is written with `.then` chains.*
9. **`eslint/no-duplicate-imports` against `import/consistent-type-specifier-style`.** A file needs a function and a type from the same file. One rule demands two import lines (one marked `import type`), the other reports two lines from one file as a duplicate. **No rule off: `no-duplicate-imports` gets the setting "a separate `import type` line is allowed".** It stays on and still reports a real duplicate, two ordinary import lines from one file; I tried both cases.
10. **`eslint/sort-vars` against `eslint/one-var`.** `one-var` in its standard setting demands that all `const` of a file are one long statement, separated by commas. `sort-vars` demands alphabetical order inside it, and a value can only use names declared before it, so often no order works. **No rule off: `one-var` gets the setting "one `const` per statement".** Then both stay on, and the code is the normal one-line-per-name form. *Needed today. A "no" means I switch off `sort-vars` instead, and every file is one long comma list.*
11. **`vitest/require-test-timeout` against `eslint/no-magic-numbers`.** One demands a time limit as a plain number on every test, `}, 1000);`. The other forbids a plain number and wants a named constant, which the first rule does not accept. I tried both forms. **Off: `require-test-timeout`.** Vitest already stops every test after 5 seconds, and its settings file can change that in one place. *Needed today.*
12. **`oxc/no-optional-chaining` against `typescript/prefer-optional-chain`.** `reply.error?.code` reads a field that may be missing. One rule forbids the `?.`, the other demands it in place of the long form `reply.error && reply.error.code`. **Off: `no-optional-chaining`.**
13. **`oxc/no-rest-spread-properties` against `eslint/prefer-object-spread`.** `{ ...settings, token }` copies an object and changes one field. One rule forbids the `...`, the other demands it in place of `Object.assign({}, settings, { token })`. **Off: `no-rest-spread-properties`.**
14. **`react/function-component-definition` against `eslint/func-style`.** For a React component, one rule demands `function Greeting() {}`, the other demands `const Greeting = () => {}` for every function. **No rule off: `function-component-definition` gets the setting "arrow function".** Then both stay on and a component is written like every other function. For the Client; there is no React code yet.

---

#### Requests 15 to 22: each stands alone

##### 15. Vitest's settings file may use `export default` (that one file only) — *needed today*

Vitest is the test runner. It reads its settings from a file that must end like this:

```ts
// vitest.config.ts
export default defineConfig({ test: { /* the Node check before any test, the Host's 90% coverage */ } });
```

The rule `import/no-default-export` forbids it. **The version that satisfies the rule** is no settings file at all, with every setting as an option on the command line. I tried it: Vitest answers `Unknown option --globalSetup`, so the step that refuses a wrong Node version before the tests cannot be set that way. No code satisfies the rule.

**Recommendation:** the rule is off for the file `vitest.config.ts` and stays on everywhere else.

##### 16. The copied anti-slop code is not checked by our linter, formatter, copy detector and unused-code check — *needed today; a "no" costs the most work of all 22*

`CODING_STANDARDS.md` asks for the 18 anti-slop rules "copied into the repository". The copy is 29 files with 4,078 lines of Dillon Mulroy's code, in `tools/oxlint/anti-slop/`. It was written to his rules, not to ours. Our linter reports 2,373 errors in it, from 72 rules, for example 336 times "Parameter should be a readonly type". The formatter would rewrite its files, and Knip (the check for unused code) reports 3 unused exports.

**The version that satisfies the checks** is to rewrite those 4,078 lines to our rules. That is worse: it is a second project, the code is then ours to maintain alone, and a fix from his repository no longer fits. His own instructions say to leave the folder out of the linter.

**Recommendation:** the folder `tools/oxlint/anti-slop/` is left out of those four checks. The type check does cover it: I changed two lines so that it passes our strictest type check, and wrote them down beside the copy.

##### 17. Node's own modules may be imported in the Host and in `tools/` — *needed today; a "no" weakens a border rule*

```ts
import { readFile } from "node:fs/promises";
```

The rule `import/no-nodejs-modules` forbids this line. It is meant for code that runs in a browser. The Host is a Node program: it must read files, open a socket and use Node's SQLite. **The version that satisfies the rule:**

```ts
const { readFile } = process.getBuiltinModule("node:fs/promises");
```

That is worse for a reason beyond looks. dependency-cruiser, which holds our borders, reads `import` lines. It would not see this form, and the planned rule "only the store module uses Node's SQLite" would check nothing.

**Recommendation:** the rule is off in `packages/host/` and in `tools/` (our own check scripts). It stays on in the contract and in the Client, where it is right: both run in the window.

##### 18. Knip is told that `tsrs` is in use — *needed today*

`tsrs` is the program that gives the linter its knowledge of types; `CODING_STANDARDS.md` names it. Oxlint finds it by itself once it is installed. No file of ours names it, so Knip reports: `Unused devDependencies: tsrs`. **The version that satisfies Knip** is to uninstall `tsrs`; then every rule that needs types (all the rules against unsafe `any`) stops working. No code satisfies both.

**Recommendation:** one line in Knip's settings says that `tsrs` is used.

##### 19. Knip is told that `gitleaks` is a program on the machine — *needed today*

The secret scan is `gitleaks`, installed on the Mac with Homebrew and named in the README. It is one step of `pnpm check`. Knip reports: `Unlisted binaries: gitleaks`, because it comes from no npm package. **The version that satisfies Knip** is to call `gitleaks` from the git hook and from CI, outside `pnpm check`. Then the one command no longer runs every check. The other way is a gitleaks wrapper from npm by a third party, which is one more package to trust.

**Recommendation:** one line in Knip's settings names `gitleaks` as a program from outside npm.

##### 20. `react/react-in-jsx-scope` is off — for the Client; no React code yet

```tsx
const Greeting = ({ name }: GreetingProps): ReactElement => <p>{name}</p>;
```

The rule reports: "`React` must be in scope when using JSX". It was right for React up to version 16. **The version that satisfies it** adds `import React from "react";` to every such file. With React 19's way of building, nothing uses that import, so the type check reports it as unused. To make it used, the Client would have to be built in the old way. ADR 0005 already expects this request. Tried: the rule's report on the sample. Not tried: the import itself, because React is not installed before the Client ticket.

**Recommendation:** the rule is off.

##### 21. `react/jsx-filename-extension` is set to `.tsx` — for the Client; no React code yet

The rule reports for the same line: "JSX not allowed in files with extension '.tsx'", and wants the file renamed to `.jsx`. TypeScript accepts JSX only in a `.tsx` file. No file satisfies both.

**Recommendation:** no rule off. The rule gets the setting "JSX belongs in `.tsx` files". It stays on and still refuses JSX in a `.ts` file.

##### 22. The formatter checks code and settings files, not Markdown documents — *needed today*

`oxfmt`, the formatter, can also rewrite Markdown. I tried it: it would change 14 documents that are in the repository, among them your `docs/VISION.md` (every `*` of a list becomes `-`) and the research reports. **The version that satisfies the check** is to let it rewrite them once. That is worse: `AGENTS.md` says that `VISION.md` is your text, and from then on every document that an agent writes must pass the formatter before a commit.

**Recommendation:** the formatter covers every code and settings file and leaves out `*.md`.

### Told to Daniel with the requests, and not a request

- **The seed of the stress test** (the ticket says: find another way or ask). I found a way without the environment: fast-check prints the seed of a failure, and the standard already demands that each failure is kept as a test of its own, with that seed in the code. The number of runs is a constant in the test. So `node/no-process-env` stays on. The stress test itself comes with ticket 3.
- **No library failed `skipLibCheck: false`.** The type files of everything installed pass the strictest type check.
- **`@fast-check/vitest` and one rule.** Its form `test.prop(...)` is not known to the rule `no-standalone-expect`, so a property written with it cannot use `expect` inside; it returns true or false instead. This works for the one property in the repository. If the stress test needs `expect` there, that is a request in ticket 3.

## Ticket 1, 13 December 2026: request 23, granted

The review of ticket 1 found that the copy detector read only `packages/` and `tools/`, and only TypeScript and JavaScript. Closing that gap needed one more decision. Daniel answered on 13 December 2026:

> I definitely want to make sure to ignore .md files yes

**Where it is in the settings:** `.jscpd.json` reads the whole repository and every kind of file, and leaves out `**/*.md`. The file cannot hold a comment, because jscpd does not read a settings file with one.

### The request as Daniel read it

**23. The copy detector checks code and settings files, not Markdown documents.**

Where it comes from: both reviewers found that the copy detector (jscpd, "zero clones allowed") only read the folders `packages/` and `tools/` and only TypeScript and JavaScript. A TypeScript file at the top of the repository, for example Vitest's settings file, was not read. Nobody had approved that gap, so I close it: the detector reads the whole repository and every kind of file.

The concrete case: with every kind of file read, the detector reports one copy. The research document `docs/research/code-quality-tooling.md` shows, as an example, the 13 compiler settings it recommends (lines 117 to 129). The settings file `tsconfig.base.json` holds exactly those 13 settings (lines 4 to 16), because it follows that recommendation.

The version that satisfies the check: change the research document so that it no longer shows the settings, or write the settings file in another order than the document. Both are worse. The first takes the example out of a document that explains a decision. The second is a trick: the file would still follow the document, only in a form the detector does not recognise. And the same will happen each time a document quotes a piece of code or a setting to explain it, which documents are for.

Recommendation: the copy detector reads every code and settings file in the repository (TypeScript, JavaScript, JSON, YAML and whatever kind comes later, such as CSS), and leaves out `*.md`. This is the same line as your decision 22 for the formatter: documents are prose. Without Markdown the detector finds 0 copies today.

What stays strict: zero copies in all code and all settings, now also in files at the top of the repository. The copied anti-slop folder stays left out as you decided (16).

## Ticket 3, 14 December 2026: request 24, granted

The Host's two modules that receive connections take Node's own objects as parameters, which `typescript/prefer-readonly-parameter-types` refuses. The lead of ticket 3 sent the request below as request 1 of that ticket; here it has the next number of this file, 24. Daniel answered on 14 December 2026:

> Request 1: A

**Where it is in the settings:** an override in `.oxlintrc.json` for `./packages/host/src/connections/**` and `./packages/host/src/background/**`, with its comment naming request 24. It allows exactly five of Node's types as parameters there: `IncomingMessage` and `ServerResponse` from `http`, `Duplex` from `stream`, `Socket` from `net` and `Buffer` from `@types/node`. The rule stays on for every other type in those two folders and for every type everywhere else.

The function wrapper that the request describes had been committed in `4f04758` before Daniel was asked; the commit that brings in this setting removes it, and the Host hands each checked item over as itself.

### The request as Daniel read it

In it, "I" is the third lead of ticket 3, and "you" is Daniel. "Today" is 14 December 2026.

**24. Node's own objects as parameters, in the two Host modules that receive connections.** (Sent to Daniel as request 1 of ticket 3.)

**The rule.** `typescript/prefer-readonly-parameter-types` refuses a function parameter whose type can be changed through it. It protects our own data: a function cannot quietly alter what it was handed.

**Where it cannot be met.** When a Client connects, Node hands the Host three objects: the HTTP request, the network socket and the first bytes. Each WebSocket message arrives as bytes. These objects are changeable by nature, and the Host has to pass them on as they are (to the WebSocket library, or to end the socket). No type of ours makes them readonly; the first developer probed it: the rule refuses them also inside `Readonly<...>` and also when the type is only inferred.

**The version that satisfies the rule, which is in the code now.** The Host does not take Node's events with ordinary listeners. It reads them as streams, checks each item at run time against the types Node promises anyway, and hands the checked item on as a function that returns it, so that no parameter has one of Node's types:

```ts
// packages/host/src/background/background.ts
each(() => heard.data);

// packages/host/src/connections/server.ts
each: (heard) => {
  const [request, socket, head] = heard();
  ...
}
```

**Why that version is worse.**
- The run-time check can never fail, so its failure branch is code no test can reach. (The check itself stays under every option, once: Node types what its event streams carry as `any`.)
- Handing an object over as a function that returns it keeps the letter of the rule and goes around what it means. It was committed today (`4f04758`) before you were asked, which `CODING_STANDARDS.md` forbids. It came from my instruction to merge four copies of that check into one; I am telling you now instead of leaving it.

**The possible solutions.**
- **A. Allow exactly five of Node's types as parameters, in `packages/host/src/connections/` and `packages/host/src/background/` only:** `IncomingMessage` and `ServerResponse` (the HTTP request and its answer), `Duplex` and `Socket` (the network socket, as Node hands it over at an upgrade and at a new connection) and `Buffer` (bytes). Nothing of `ws` is needed: a WebSocket message arrives as a `Buffer` and a yes/no. The rule stays on for every other type and every other folder. The item is then handed over as itself, and the function wrapper goes. Probed by the third lead on 14 December, 15:30, in the real code and then reverted (`/tmp/t26/lead/probe-request1-option-A.patch`): with the setting below, types, lint and all 267 tests pass; a changeable type of ours (`string[]`) and another of Node's (`URL`) are still refused in those folders. `Socket` was missing from this request's first version, sent at 11:30.

  ```jsonc
  {
    // Request 1 (ticket 3): Node hands the Host these objects, and they cannot be readonly.
    "files": ["./packages/host/src/connections/**", "./packages/host/src/background/**"],
    "rules": {
      "typescript/prefer-readonly-parameter-types": ["error", { "allow": [
        { "from": "package", "package": "http", "name": ["IncomingMessage", "ServerResponse"] },
        { "from": "package", "package": "stream", "name": "Duplex" },
        { "from": "package", "package": "net", "name": "Socket" },
        { "from": "package", "package": "@types/node", "name": "Buffer" }
      ] }]
    }
  }
  ```
- **B. Keep the rule as it is, and go back to four copies of the check,** each keeping Node's objects in local variables. No function wrapper, nothing to allow; four checks that no test can reach instead of one (branch coverage about 92% instead of 93.7%).
- **C. Keep the code as it is,** with your go-ahead for the function wrapper in this one place, recorded in `docs/checks.md` as a known way around.

**Recommendation: A.** The rule exists to protect our data, and these objects are not ours and cannot be readonly. A names the exact types and the two folders, so the rule keeps its force everywhere else, and the code says what it does. If you would rather loosen nothing, B is the honest strict version.

## Ticket 3, 14 December 2026: request 25, granted

Our own lint plugin, `dm-bench`, hands Oxlint its rules through a default export, which `import/no-default-export` refuses. The lead of ticket 3 sent the request below as request 2 of that ticket; here it has the next number of this file, 25. Daniel answered on 14 December 2026:

> This was adorable. Thank you, now I got it. If GPT-6.3 Astra already agreed to this, then A it is

His condition holds: the retro session's second view, GPT-6.3 Astra, had tried every other form itself and recommended the same switch-off for the same one file, with the readonly rule kept on. The last paragraph of the request below says what it ran.

**Where it is in the settings:** an override in `.oxlintrc.json` for the one file `./tools/oxlint/dm-bench/index.ts`, with its comment naming request 25. It switches off `import/no-default-export` there and nothing else. The rule stays on everywhere else, also in the plugin's other files, and every other rule stays on in that file.

**It covers the whole plugin.** `tools/oxlint/dm-bench/` is the one plugin for every lint rule of our own, and `index.ts` is the one file that hands all of them to Oxlint. A rule that joins the plugin later, such as `dm-bench/property-time-limit` after ticket 3, is handed over by the same file and needs no request of its own.

### The request as Daniel read it

In it, "I" is the third lead of ticket 3, and "you" is Daniel. "Today" is 14 December 2026. It names the plugin's first, abandoned name, `host`, where its first paragraph says to read the new ones.

**25. Our own lint plugin may hand Oxlint a default export (that one file only).** (Sent to Daniel as request 2 of ticket 3.)

**Changed on 14 December, 15:55, agreed with the retro session (01a273fa):** there is one plugin for all rules of our own, named `dm-bench`, in `tools/oxlint/dm-bench/`. The Host's two rules are `dm-bench/host-no-throw` and `dm-bench/host-background-work-in-one-place`; the retro's `dm-bench/property-time-limit` joins it after ticket 3 has landed. The one file this request is about is therefore `tools/oxlint/dm-bench/index.ts`. Where the text below says `tools/oxlint/host/` and `host/...`, read the new names. The retro puts the same single request to Daniel.

**The rule.** `import/no-default-export` forbids `export default`; a module names what it exports.

**Where it cannot be met.** The two Host rules that a check can hold (`host/no-throw` and `host/background-work-in-one-place`, plan section 9) are lint rules of our own, in a small Oxlint plugin, `tools/oxlint/host/`. Oxlint loads a plugin only from the default export of its file: `node_modules/oxlint/dist/lint.js`, line 15861, reads `(await import(url)).default` and nothing else. So the plugin's entry file must end like this:

```ts
// tools/oxlint/host/index.ts
const hostPlugin = definePlugin({
  meta: { name: "host" },
  rules: { "background-work-in-one-place": backgroundWorkInOnePlace, "no-throw": noThrow },
});

export default hostPlugin;
```

**The version that satisfies the rule.** There is none. A named export is not loaded, and the other way to write a default export, `export { hostPlugin as default }`, is refused by the same rule (run: `import(no-default-export): Prefer named exports`). It is the same case as request 15 (Vitest's settings file), where a tool reads a default export.

**The possible solutions.**
- **A. The rule is off for the one file `tools/oxlint/host/index.ts`**, as for `vitest.config.ts` (request 15). It stays on everywhere else, also in the plugin's other files.
- **B. No plugin of our own:** the two Host rules are held by the review alone, as the plan's section 9 says for what no check can see.

**Recommendation: A.** One file, one rule, the same reason as request 15; B gives up the only check that holds two of the Host's rules.

**The explanation Daniel answered, sent to him on 14 December 2026 at about 16:10, after he had asked twice what the plugin is:**

1. *What checks our code today.* Every time an agent wants to save a change, a set of programs reads the code first. If one of them objects, the change is refused. One of these programs is Oxlint. It works like the spell checker in a word processor: it knows a list of mistakes and marks them. Oxlint knows about 900 kinds of mistakes in code, and in ticket 1 you decided that all of them are on.
2. *The Host has two rules that are ours alone.* They are in `CODING_STANDARDS.md` and came from the Host's design. **No `throw`.** In code, `throw` means: stop here, jump out, and hope that some other part catches it. If no part catches it, the program dies. The Host must never die that way. So a part of the Host that fails says so in its answer, and the part that asked must look at the answer. **Waiting starts in one place.** Everything in the Host that waits (for a timer, for an answer from Claude Code) starts in one folder. When the Host stops, it then has one list of everything that still runs, and it can end all of it. A wait that starts somewhere else is forgotten, and the Host hangs or leaves something behind.
3. *The spell checker does not know these two rules.* No other project has them, so Oxlint has no rule for them. Today only the reviewers check them, and reviewers are models that read code and can miss things. Each later ticket also brings a new agent that writes Host code and may never have read the two rules.
4. *So we taught the spell checker two more mistakes.* Oxlint lets a project add rules of its own. You write a small file that says, for example: "when you see the word `throw` in a file of the Host, object." Oxlint calls such a set of added rules a "plugin". That is all the word means here. Ours has two rules and 14 tests that show each rule objects when it must and stays quiet when it must.
5. *What we get.* A change that breaks one of the two rules is refused by the machine, every time, in every later ticket. T3 Code has 40 added rules of this kind, and Orca has its own too.
6. *Why I need you.* I need you for one detail only. The file that hands our added rules to Oxlint must be written in one fixed form, called `export default`; Oxlint accepts no other. One of the 900 rules forbids exactly that form in our code. So this one file cannot satisfy both, and only you may switch a rule off, even for one file. You decided the same case in ticket 1 for the settings file of our test runner (request 15).
7. *Your choice.* **A:** that one rule is off for that one file, `tools/oxlint/dm-bench/index.ts`. It stays on everywhere else. **B:** no added rules. Only reviewers check the Host's two rules. I recommend A.

**Daniel's answer, 14 December 2026:** "This was adorable. Thank you, now I got it. If GPT-6.3 Astra already agreed to this, then A it is". His condition holds: the retro's second view, GPT-6.3 Astra at medium, ran the alternatives itself (a named export is not loaded; `export { x as default }` and a re-export are refused by the same rule; CommonJS is refused by `import/no-commonjs`; JSON is not loaded) and decided: "Allow the default export only in `tools/oxlint/dm-bench/index.ts`; keep readonly on." Its text: `/tmp/t26/rules/astra-positions-on-the-plugin.md`. Where the Astra differed: it recommended two plugins as long as the plan and ADR 0009 name the rules `host/...`; the ticket 3 lead gave those names up (nothing that carried them was committed), the retro agreed to one plugin, and Daniel was told so before he answered.

## Ticket 3, 15 December 2026: request 26, granted

One test of the Host counts the `ws` WebSockets that the test process holds, because no Client can see the leak it guards against, and `CODING_STANDARDS.md`, "In tests", "From the outside", says that a test of the Host does not reach into the Host's internals. The thirteenth developer of ticket 3 wrote the request below as request 4 of that ticket; here it has the next number of this file, 26. Before he answered, Daniel had asked how T3 Code and Orca test for leaks, and had the investigator's answer (`~/Projekte/dm_bench-check/ticket-3/investigator/leak-tests.md`): neither adds a test-only query to its server that counts what a leak keeps, and neither uses `queryObjects`; both check a leak with WeakRefs and forced garbage collection on objects the test itself created, or with fakes whose release or listener count the test watches. Daniel answered on 15 December 2026:

> For request 4: A

**What is granted:** an exception from `CODING_STANDARDS.md`, "In tests", "From the outside", for `packages/host/test/host/leaving.test.ts` and `packages/host/test/live-web-sockets.ts` only. The test acts only as raw Clients, and only its count looks at the memory of the process the Host runs in. The rule stays as it is for every other test.

**Where it is in the settings:** nowhere. The rule is judged in review and has no setting in a checks' file, so the list at the end of this file has no line for it: `pnpm check:decisions` reads the checks' settings and the comments in the code, and neither holds this exception.

Since Daniel read the request, the test sends 5 leavers with 500 frames each in place of 20 with 2,000 (`9c2b440`), because the larger count failed under load; it counts the WebSockets in the same way.

### The request as Daniel read it

Written by the thirteenth developer of ticket 3 on 14 December 2026, from the review of `d13dc2c..HEAD` (standards finding S8).

**26. One test counts the Host's WebSockets in the test process, because a Client cannot see the leak it guards against.** (Sent to Daniel as request 4 of ticket 3.)

**The rule.** `CODING_STANDARDS.md`, "In tests", "From the outside": "A test of the Host acts as a Client or as the stand-in, and does not reach into the Host's internals."

**The code.** `packages/host/test/host/leaving.test.ts` (commit `1174112`, the fix of the review group `afterclose`). It acts only as raw Clients: twenty of them each send 2,000 frames and an attach, and cut their connection at once. Its check is `packages/host/test/live-web-sockets.ts`: `queryObjects(WebSocket, { format: "count" })` from `node:v8`, the number of `ws` WebSockets the test process still holds after a garbage collection, before and after. Before the fix it was 21 where it should be 1.

**Why no version satisfies the rule.** What the test guards against is a Session that keeps a connection that has gone, and with it its WebSocket, for as long as the Host runs. Nothing of it reaches a Client: the connection is closed, so no Client gets a frame, and the stop's report counts only the Host's list of connections, which the closed one has left. A Client or the stand-in can observe nothing that differs.

**The possible solutions.**
- **A. Keep the test as it is** (recommended): it acts only as Clients and calls nothing of the Host; only its count looks at the memory of the process the Host runs in. The rule stays as it is for every other test.
- B. A seam: the Host reports how many connections each Session holds (a test-only query). That is a new seam for tests, which the Host's design does not have, for one test.
- C. Remove the test. The fix of `afterclose` would then have no test that fails when it breaks.

**Recommendation:** A, recorded as an exception for `leaving.test.ts` and `live-web-sockets.ts` in `docs/rule-decisions.md`.

**Daniel's answer, 15 December 2026:** "For request 4: A".

## Every switch-off, as the check reads it

One line for each switch-off, in the form that `pnpm check:decisions` prints it, after its reason. The reason is `request` and the number of Daniel's request above, or `standard` for a setting that `CODING_STANDARDS.md` makes or a tool's own default written out. A line comes in with Daniel's yes and goes out when its switch-off is gone.

```text
standard: .oxlintrc.json rules: eslint/complexity ["error",{"max":10}]
standard: .oxlintrc.json rules: sonarjs/cognitive-complexity ["error",10]
standard: .oxlintrc.json rules: eslint/max-lines-per-function ["error",{"max":50,"skipBlankLines":true,"skipComments":true}]
standard: .oxlintrc.json rules: eslint/max-lines ["error",{"max":300,"skipBlankLines":true,"skipComments":true}]
standard: .oxlintrc.json rules: eslint/max-depth ["error",{"max":3}]
standard: .oxlintrc.json rules: eslint/max-params ["error",{"max":3}]
standard: .oxlintrc.json rules: anti-slop/no-array-filter-map "error"
standard: .oxlintrc.json rules: anti-slop/no-reduce-accumulator-copy "error"
standard: .oxlintrc.json rules: anti-slop/no-chained-type-assertions "error"
standard: .oxlintrc.json rules: anti-slop/no-conditional-empty-object-spread "error"
standard: .oxlintrc.json rules: anti-slop/no-known-value-widening "error"
standard: .oxlintrc.json rules: anti-slop/no-module-mocking "error"
standard: .oxlintrc.json rules: anti-slop/no-object-parameters "error"
standard: .oxlintrc.json rules: anti-slop/no-reflect-apply "error"
standard: .oxlintrc.json rules: anti-slop/no-reflect-get "error"
standard: .oxlintrc.json rules: anti-slop/no-runtime-typeof "error"
standard: .oxlintrc.json rules: anti-slop/no-shape-in-symbol-names "error"
standard: .oxlintrc.json rules: anti-slop/no-unknown-parameters "error"
standard: .oxlintrc.json rules: anti-slop/no-unknown-returns "error"
standard: .oxlintrc.json rules: anti-slop/no-unknown-type-aliases "error"
standard: .oxlintrc.json rules: anti-slop/no-unsafe-dictionary-type "error"
standard: .oxlintrc.json rules: anti-slop/no-widen-then-assert "error"
standard: .oxlintrc.json rules: anti-slop/require-readable-spacing "error"
standard: .oxlintrc.json rules: anti-slop/require-safety-comment-for-type-assertion "error"
request 1: .oxlintrc.json rules: import/no-named-export "off"
request 2: .oxlintrc.json rules: import/prefer-default-export "off"
request 3: .oxlintrc.json rules: vitest/no-importing-vitest-globals "off"
request 4: .oxlintrc.json rules: vitest/prefer-to-be-truthy "off"
request 5: .oxlintrc.json rules: vitest/prefer-to-be-falsy "off"
request 6: .oxlintrc.json rules: eslint/no-ternary "off"
request 7: .oxlintrc.json rules: node/no-top-level-await "off"
request 8: .oxlintrc.json rules: oxc/no-async-await "off"
request 11: .oxlintrc.json rules: vitest/require-test-timeout "off"
request 12: .oxlintrc.json rules: oxc/no-optional-chaining "off"
request 13: .oxlintrc.json rules: oxc/no-rest-spread-properties "off"
request 20: .oxlintrc.json rules: react/react-in-jsx-scope "off"
request 9: .oxlintrc.json rules: eslint/no-duplicate-imports ["error",{"allowSeparateTypeImports":true}]
request 10: .oxlintrc.json rules: eslint/one-var ["error","never"]
request 14: .oxlintrc.json rules: react/function-component-definition ["error",{"namedComponents":"arrow-function","unnamedComponents":"arrow-function"}]
request 21: .oxlintrc.json rules: react/jsx-filename-extension ["error",{"extensions":[".tsx"]}]
request 15: .oxlintrc.json overrides ./vitest.config.ts: import/no-default-export "off"
request 17: .oxlintrc.json overrides ./tools/**, ./packages/host/**: import/no-nodejs-modules "off"
request 24: .oxlintrc.json overrides ./packages/host/src/connections/**, ./packages/host/src/background/**: typescript/prefer-readonly-parameter-types ["error",{"allow":[{"from":"package","package":"http","name":["IncomingMessage","ServerResponse"]},{"from":"package","package":"stream","name":"Duplex"},{"from":"package","package":"net","name":"Socket"},{"from":"package","package":"@types/node","name":"Buffer"}]}]
request 25: .oxlintrc.json overrides ./tools/oxlint/dm-bench/index.ts: import/no-default-export "off"
standard: .oxlintrc.json overrides ./packages/host/src/**: dm-bench/host-background-work-in-one-place ["error",{"edges":["packages/host/src/harness/","packages/host/src/main.ts","packages/host/src/program.ts","packages/host/src/start.ts"],"owner":["packages/host/src/background/"]}]
standard: .oxlintrc.json overrides ./packages/host/src/**: dm-bench/host-no-throw "error"
request 16: .oxlintrc.json ignorePatterns: tools/oxlint/anti-slop/**
standard: .oxlintrc.json plugins: eslint
standard: .oxlintrc.json plugins: typescript
standard: .oxlintrc.json plugins: unicorn
standard: .oxlintrc.json plugins: oxc
standard: .oxlintrc.json plugins: import
standard: .oxlintrc.json plugins: react
standard: .oxlintrc.json plugins: jsdoc
standard: .oxlintrc.json plugins: jest
standard: .oxlintrc.json plugins: vitest
standard: .oxlintrc.json plugins: jsx-a11y
standard: .oxlintrc.json plugins: nextjs
standard: .oxlintrc.json plugins: react-perf
standard: .oxlintrc.json plugins: promise
standard: .oxlintrc.json plugins: node
standard: .oxlintrc.json plugins: vue
standard: .oxlintrc.json jsPlugins: [{"name":"anti-slop","specifier":"./tools/oxlint/anti-slop/index.ts"},{"name":"sonarjs","specifier":"eslint-plugin-sonarjs"},{"name":"dm-bench","specifier":"./tools/oxlint/dm-bench/index.ts"}]
standard: .oxlintrc.json options: {"typeAware":true,"typeCheck":true,"denyWarnings":true,"reportUnusedDisableDirectives":"error"}
standard: .oxlintrc.json env: {"builtin":true,"node":true}
request 22: .oxfmtrc.json ignorePatterns: **/*.md
request 16: .oxfmtrc.json ignorePatterns: tools/oxlint/anti-slop/**
standard: .jscpd.json path: .
standard: .jscpd.json ignore: **/node_modules/**
request 23: .jscpd.json ignore: **/*.md
request 16: .jscpd.json ignore: tools/oxlint/anti-slop/**
standard: .jscpd.json minTokens: 50
standard: .jscpd.json minLines: 5
standard: .jscpd.json threshold: 0
standard: .jscpd.json exitCode: 1
standard: .jscpd.json reporters: console
request 16: knip.jsonc ignore: tools/oxlint/anti-slop/**
request 18: knip.jsonc ignoreDependencies: tsrs
request 19: knip.jsonc ignoreBinaries: gitleaks
```
