# Research: technology stack of the DM Bench desktop Client, as of 8 December 2026

This file prepares a recommendation; it decides nothing. Fixed and not reopened: Electron (ADR 0004), TypeScript 7 strict, the toolchain in `CODING_STANDARDS.md`, no code from T3 Code or Orca (ADR 0001).

Labels: **Observed**: I ran it and saw the output. **Read**: from source code or documentation (path or URL given). **Inferred**: my conclusion from the two.

Versions and dates come from the npm registry (`registry.npmjs.org/<package>`, fields `dist-tags.latest` and `time`), fetched on 8 December 2026 with `client-scratch/npmver.sh`, unless another source is named. The reference clones are `pingdotgg/t3code` at commit `75d7608` and `stablyai/orca` at `cd572e4`, both from 8 December 2026. I did not `git pull` them: the brief forbids changes in `~/Projekte/dm_bench-reference/`. Installed apps: T3 Code (Beta) 0.1.15 and Orca 1.4.299.

> **Note from the session that commissioned this research (8 December 2026):** after this file was written, Daniel cut Milestone 1 smaller. Pasted images (story 33), file mentions (34), the slash-command menu (35) and follow-ups while Claude works (37) moved to later steps. Section 10 was written against the earlier scope; its recommendation holds, and its seams are what makes those stories additions later.

## Summary

| # | Area | Recommendation | Strongest alternative | Reversibility |
|---|---|---|---|---|
| 1 | UI framework | React 19.3 | Solid 2.0 | Very hard. Needs an ADR. |
| 2 | Styling and tokens | Tailwind CSS 4.3. All tokens live as CSS custom properties in one `tokens.css` and are mapped into Tailwind with `@theme`. | CSS Modules plus custom properties, with no framework | Hard: utility classes spread through every file. The tokens themselves are cheap to change. Needs an ADR. |
| 3 | Component library | shadcn/ui on Base UI, copied in and rewritten to our rules. AI Elements and shadcn's chat components serve as patterns. | shadcn/ui on Radix | Medium. The copied code is ours, and changing the primitive library means swapping one component at a time. Record it in the styling ADR. |
| 4 | Client state and streamed events | A framework-free client runtime made of Zustand 5 vanilla stores, fed by Host events, with text deltas flushed once per animation frame | Jotai 3, or Effect atoms (T3's choice) | Medium if the runtime stays behind one module. The event shape belongs to the Host contract, not here. |
| 5 | Markdown and syntax colouring | Streamdown 2.8 with Shiki 4 on its JavaScript regex engine | react-markdown 10.1 plus remend (Orca's choice) | Easy: one component. No ADR. |
| 6 | Diffs | `@pierre/diffs` 1.7 | `@codemirror/merge` 6.13, once an editor exists | Easy to medium. No ADR. |
| 7 | Long lists | Legend List 3.9 (`@legendapp/list/react`), after a measured spike | TanStack Virtual 3.14 (Orca's choice) | Medium: one transcript component. No ADR. |
| 8 | Electron build tool | Electron Forge 8 with `@electron-forge/plugin-vite` | electron-vite 6 (Orca's choice) | Medium: config and scripts. A short ADR, because it settles open question 8 of the code-quality research. |
| 9 | Impeccable | Not a library choice. It needs a renderer that also runs in a normal browser from the Vite dev server, a dev-only CSP allowance, and tokens as CSS custom properties. | n/a | n/a |
| 10 | Prompt box | A plain `<textarea>` inside our own `PromptBox` component. Trigger detection (`@`, `/`) is a pure function of text and caret, the menu sits outside the editor, and the box submits text plus attachments. | TipTap 3 from day one (what T3 and Orca use) | Medium, if the seam is built in Milestone 1: moving to TipTap then swaps one component. No ADR. |

The hands-on pass (section "Hands-on pass in T3 Code and Orca") changed no recommendation. It refined areas 5 and 7: one shared highlighter for code blocks and diffs, and a blank-gap measurement added to the list spike.

**Two decisions only Daniel can make** (details in "Decisions research cannot prepare" below):
- "Oxlint with every rule as an error" cannot hold literally. Some rules contradict each other (observed).
- `skipLibCheck: false` rejects some candidate libraries' own type files (observed).

---

## 1. UI framework

**T3 Code and Orca.**
- Both use React (Read).
  - T3: `react` 19.3.0 in `pnpm-workspace.yaml` (catalog) and `apps/web/package.json`.
  - Orca: `react` ~19.2.9 in `package.json`.
- Both run the React Compiler (Read).
  - Orca: through `@vitejs/plugin-react`'s `compiler` option (`config/build-plugins/react-compiler.ts`).
  - T3: has `apps/web/src/reactCompilerCoverage.test.ts`.
- The installed T3 build contains React's error URL `react.dev/errors` (Observed: `grep -a -c` on `T3 Code (Beta).app/Contents/Resources/app.asar`).

**Candidates.**

| Candidate | Latest | Date | Licence |
|---|---|---|---|
| React / react-dom | 19.3.1 | 2026-10-14 | MIT |
| `@types/react` | 19.3.3 | 2026-11-25 | MIT |
| Solid | 2.0.5 | 2026-12-06 | MIT |
| Svelte | 5.60.2 | 2026-12-04 | MIT |
| Vue | 3.5.47 | 2026-12-03 | MIT |
| Preact | 11.3.0 | 2026-12-05 | MIT |

Solid 2.0.0 shipped on 2026-11-17, three weeks ago (Read: npm `time`).

**Fit with our toolchain.** React 19.3.1 and `@types/react` 19.3.3 type-check under TypeScript 7.0.2 with the strictest options from `docs/research/code-quality-tooling.md` and `skipLibCheck: false`, with zero errors (Observed: `client-scratch/tscheck`, `tsc -p .`). `@vitejs/plugin-react` 6.3.1 (2026-12-02) carries the compiler option (Read: Orca's config uses it).

**Recommendation: React 19.3.** Every library recommended in areas 3 to 7 is React-first or React-only:
- shadcn/ui and its chat components;
- Streamdown;
- `@pierre/diffs/react`;
- Legend List.

So are the later editors: Monaco and CodeMirror have mature React wrappers, and TipTap, the editor in both references, ships `@tiptap/react` (Read: both `package.json`). Legend List has the same API on React Native (Read: its exports `./react` and `./react-native`). That keeps a native phone app possible later, beside the web view wrapper ADR 0004 names (Inferred).

**Strongest alternative: Solid 2.0.** It has finer-grained updates, which suit streaming. It loses because 2.0 is three weeks old, and none of the component, diff or list libraries above ship Solid versions (Inferred). Svelte and Vue lose for the same ecosystem reason.

**Reversibility: very hard.** Every view file depends on it. It needs an ADR.

## 2. Styling and where design tokens live

**T3 Code and Orca.** Both use Tailwind 4 with tokens as CSS custom properties.

- **T3** (Read):
  - `tailwindcss` 4.3.3 (catalog).
  - Tokens in `apps/web/src/index.css`: `:root` at line 98, `@theme` at 185, `@theme inline` at 192.
  - Runtime-imported themes are sanitised in `apps/web/src/themeCss.ts`, so that "a url() on an attribute selector can send what is on screen to another host".
- **Orca** (Read):
  - `tailwindcss` ^4.3.5.
  - One `src/renderer/src/assets/main.css` with 774 custom-property declarations: `@theme` at line 47, `@theme inline` at 60, `:root` at 287, `.dark` at 504.

**Candidates.**

| Candidate | Latest | Date | Licence |
|---|---|---|---|
| Tailwind CSS / `@tailwindcss/vite` | 4.3.5 | 2026-11-06 | MIT |
| vanilla-extract | 1.21.3 | 2026-10-08 | MIT |
| Panda CSS | 2.6.0 | 2026-11-19 | MIT |
| StyleX | 0.19.2 (pre-1.0) | 2026-11-12 | MIT |

CSS Modules need no package.

**Fit, observed.** In `client-scratch/ev-app` I put colour, font and spacing tokens in one `tokens.css` under `@theme` and used them as `bg-surface`, `text-ink` and `font-sans`. The build emitted `--color-surface: oklch(98% .01 90)` and `.bg-surface { background-color: var(--color-surface) }`. Every utility reads the variable, so changing one line in `tokens.css` changes the whole app (Observed: `electron-vite build`, then a grep of `out/renderer/assets/*.css`).

**Recommendation: Tailwind 4.3 with one token file.**
- Primitive and semantic tokens are CSS custom properties in `:root` (and `.dark`), mapped into utilities with `@theme inline`. This is the convention shadcn/ui documents: "These tokens live in your CSS file under `:root` and `.dark`" and "To add a new token, define it under `:root` and `.dark`, then expose it to Tailwind with `@theme inline`" (Read: [shadcn theming](https://ui.shadcn.com/docs/theming)).
- The same variables can drive the parts Tailwind cannot reach:
  - `@pierre/diffs` renders into a shadow root and reads `--diffs-*-override` variables (Read: `attachShadow` in `packages/diffs/src/components/FileDiff.ts:2688` and `--diffs-bg-*-override` in `src/style.css` of `pierrecomputer/pierre`).
  - Custom properties inherit into shadow DOM, so those overrides can point at our tokens (Inferred).
  - Shiki can colour code from CSS variables (Inferred; not tested).
- Impeccable scans CSS custom properties first (area 9).

**Strongest alternative: CSS Modules plus the same custom properties.** It adds no dependency, and the token file stays identical. It loses because shadcn/ui, Streamdown and AI Elements all ship Tailwind class strings, which would have to be rewritten. Streamdown asks you to add its classes to Tailwind's sources (Read: Streamdown README). vanilla-extract adds typed tokens, but its components would be rewrites too (Inferred).

**Reversibility.** The tokens are cheap to change: one file. Leaving Tailwind is hard, because classes sit in every component. This fits the styling ADR.

## 3. Component library

**T3 Code and Orca** (Read):
- **T3:** shadcn/ui with style `base-mira` on Base UI (`apps/web/components.json`; `@base-ui/react` ^1.9.0). Its own copies live in `apps/web/src/components/ui/` (button, dialog, menu, sidebar, toast and others).
- **Orca:** shadcn/ui with style `new-york-v4` on Radix (`components.json`; `radix-ui` ^1.6.7). It also uses `cmdk` and `sonner`, and runs `@shadcn/lint` and a design-system lint (`package.json` script `lint:design-system`).
- **Installed builds:** the T3 asar contains `base-ui` (27 hits) and `data-slot="` (78); the Orca asar contains `radix` (9) (Observed: `grep -a -o -F … | wc -l`).

**Candidates.**

| Candidate | Latest | Date | Licence |
|---|---|---|---|
| `shadcn` CLI | 4.24.1 | 2026-12-04 | MIT |
| `@base-ui/react` | 1.9.0 | 2026-10-09 | MIT |
| `radix-ui` | 1.8.4 | 2026-12-07 | MIT |
| `react-aria-components` | 1.23.0 | 2026-12-02 | Apache-2.0 |
| `@ark-ui/react` | 5.40.1 | 2026-11-23 | MIT |
| `@shadcn/react` (headless parts) | 0.3.1 | 2026-08-31 | MIT |
| `ai-elements` | 1.9.1 | 2026-10-14 | Apache-2.0 |

What the primary sources say (Read):
- **Base UI became shadcn/ui's default in July 2026:** "New projects now use Base UI by default. Radix is still fully supported" ([changelog 2026-07](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default)).
- **October 2026: Trace, Code Block and AI Elements.** shadcn/ui shipped **Trace**, **Code Block** and **AI Elements** "for Base UI, React Aria and Radix across all eight styles" ([changelog](https://ui.shadcn.com/docs/changelog)). Earlier in 2026 it added Message Scroller, Message, Bubble, Marker, Attachment and Questionnaire (June and August).
- **AI Elements moved into shadcn/ui.** The old project says: "AI Elements is moving to shadcn/ui. This project will be deprecated at the end of November 2026" ([vercel/ai-elements README](https://github.com/vercel/ai-elements)).
- **The new AI Elements are patterns, not a package.** They are "a composition of shadcn/ui components that you copy into your project. There is no package to install" ([AI Elements](https://ui.shadcn.com/docs/ai-elements)). The 21 patterns map well onto the spec:
  - Tool, Confirmation (permission card), Reasoning, Subagent, Queue (todo list), Prompt Input, Plan and Context.
  - Questionnaire covers multiple-choice questions.
- **The patterns assume Vercel's AI SDK message model.** Each page "shows how to render the pattern from AI SDK message parts" (changelog). The old elements import `UIMessage` and `ToolUIPart` from the `ai` package (Read: `packages/elements/src/message.tsx:19` and `tool.tsx:10` in `vercel/ai-elements`).

**Fit, observed** (`client-scratch/tscheck`):
- **Base UI and Radix pass.** `@base-ui/react` 1.9.0 and `radix-ui` 1.8.3 type-check under TS 7.0.2 strict with `skipLibCheck: false`, with zero errors.
- **React Aria fails.** `react-aria-components` 1.23.0 raises 6 errors inside its own `.d.ts` (`Group.d.ts(37,18)` and `OverlayArrow.d.ts(9,18)`, TS2320 "cannot simultaneously extend types"). They disappear with `exactOptionalPropertyTypes: false` or with `skipLibCheck: true`. React Aria is therefore out unless one of those two is loosened.
- **Copied code breaks our limits.** I downloaded eight `base-nova` registry files from `https://ui.shadcn.com/r/styles/base-nova/<name>.json`: button, dialog, dropdown-menu, sidebar, message-scroller, code-block, trace and questionnaire.
  - `sidebar.tsx` is 730 lines (limit 300).
  - `oxlint -D all` with the react, jsx-a11y, react-perf and import plugins reports 733 problems in these files. The largest counts: `explicit-function-return-type` 90, `no-rest-spread-properties` 87, `func-style` 87, `react/jsx-props-no-spreading` 84, `react/no-multi-comp` 74, `react/forbid-component-props` 53, `max-lines-per-function` 5.

**Recommendation: shadcn/ui on Base UI, treated as a starting point that we rewrite.**
- Copy a component only when a ticket needs it. Rewrite it to pass our checks, and keep the shadcn token names so the theme stays one file.
- Use the AI Elements and chat components (Message Scroller, Trace, Code Block, Questionnaire, Tool, Confirmation, Reasoning, Subagent, Queue, Prompt Input) as patterns.
- Map the Host's Claude Code messages to our own view model. Do not add the `ai` package: its message types are Vercel's model, not the Host contract (Inferred).
- On copying: ADR 0001 forbids code from T3 and Orca. shadcn/ui code is MIT and is made to be copied, so ADR 0001 does not cover it (Inferred).

**Strongest alternative: shadcn/ui on Radix.** It is as mature, very active (released 2026-12-07), Orca's choice, and passes the strict check. It loses only on direction: Base UI is shadcn's default for new projects and T3's choice, so new patterns appear there first (Inferred).

**Reversibility: medium.** The code is ours. Swapping the primitive library means rewriting each wrapper, and the usage sites stay unchanged if the wrapper's props stay. Record this in the styling ADR.

## 4. Client state and how streamed Host events reach the screen

**T3 Code** (Read):
- `packages/client-runtime` is shared by web, desktop and mobile. It owns the connection and the domain state as Effect atoms: `effect/reactivity` `Atom` and `AtomRegistry` in `src/state/threadDetail.test.ts`, and `@effect/atom-react` in `apps/web/package.json`.
- Zustand holds local UI state (`apps/web/src/uiStateStore.ts`, `diffPanelStore.ts` and others).
- Clients subscribe to thread streams with replay cursors (`docs/research/t3-code.md` §2.5).

**Orca** (Read):
- Zustand is used across the renderer (`from 'zustand'` appears in 187 renderer files).
- A keyed-subscription layer reports which keys changed so that only those rows update (`src/renderer/src/store/keyed-subscriptions/keyed-entity-store.ts`).
- The wire sends `snapshot | batch | reset` of reduced current states rather than deltas (`docs/research/orca.md` §4.3).
- Streamed text is paced before it is drawn (`components/native-chat/markdown/use-native-chat-paced-text.ts`).

**Candidates.**

| Candidate | Latest | Date | Licence |
|---|---|---|---|
| Zustand | 5.1.0 | 2026-11-06 | MIT |
| Jotai | 3.1.0 | 2026-12-01 | MIT |
| `@tanstack/store` | 0.11.3 (pre-1.0) | 2026-11-22 | MIT |
| Effect / `@effect/atom-react` | 4.2.1 | 2026-12-06 | MIT |
| XState | 5.33.5 | 2026-12-06 | MIT |
| MobX | 7.1.8 | 2026-11-26 | MIT |
| Valtio | 2.3.2 | 2026-05-01 | MIT |

Zustand's repository shows 3 open issues and was pushed 2026-12-07 (Read: GitHub API).

**Fit, observed.** Zustand 5.1.0 and Jotai 3.1.0 type-check under the strict settings, and type-aware Oxlint (`oxlint-tsgolint` 7.0.2009) with every `no-unsafe-*` rule and `no-explicit-any` reports nothing on code that uses them. As a control, the same rules caught a planted `JSON.parse` `any` (`src/leak.ts`, 2 errors, file then removed).

**Recommendation** (Inferred, from the two references and the spec):
- **One framework-free client runtime module** owns three things:
  - the Host connection;
  - per-Session Zustand vanilla stores (`zustand/vanilla`, no React import);
  - a reducer that applies Host events.
- **Streamed text deltas** go into a buffer that is flushed into the store once per animation frame. Completed messages replace their streamed version, which matches the spec ("the store keeps completed content").
- **React reads through selectors.** Only the streaming row re-renders, and Streamdown's per-block memoisation (area 5) keeps that cheap.
- **The phone Client** can reuse the runtime unchanged.
- **The event shape** (snapshot, ordered events, cursor, reconnect) is part of the Host contract the Host investigator covers; the Client only consumes it.

**Strongest alternative: Jotai 3.** It suits one atom per message, and it has a vanilla store too. It loses narrowly: Zustand is the store both references use for UI state, and its selector model is simpler to read. Effect atoms (T3) would bring in Effect as a whole programming model, which is a far larger choice than state (Inferred).

**Reversibility: medium** while the store stays behind the runtime module's interface. No ADR. The Host event contract does need one, on the Host side.

**Hands-on result: supports.**
- **Streamed text arrives in steps.** In T3's web client on Claude Haiku 5.5, the last message grew in steps of about 400 to 560 characters, every 0.45 to 0.9 s, not token by token (Observed: MutationObserver log, two runs). A per-frame flush costs nothing at that rate and still covers faster Models (Inferred).
- **The sidebar shows each Session's waiting state.** T3's sidebar marked my Session "Approval" while a permission was pending and "Input" while a question was open (Observed). That is spec story 15, and it needs Session state outside the open conversation, which the store design gives.

## 5. Markdown rendering and syntax colouring while text streams

**T3 Code** (Read):
- Markdown: its own `unified` / `remark-parse` / `remark-gfm` / `rehype-sanitize` pipeline (`packages/shared/src/markdownPipeline.ts`).
- Streaming: `apps/web/src/components/chat/markdownStreamBlocks.ts` cuts the text at blank lines that close every open block, "so each piece renders exactly as it would inside the whole text".
- Highlighting: `@pierre/diffs`' highlighter with `preferredHighlighter: "highlights"`, whose comment says "Highlights' hand-written WASM lexers tokenize large files 10-40x faster than Shiki" (`apps/web/src/lib/syntaxHighlighting.ts`).

**Orca** (Read):
- Markdown: `react-markdown` ^10.1.0 plus `remend` 1.5.1, which repairs unterminated markdown (`components/comment-markdown/CommentMarkdown.tsx:22` and `:312`).
- Highlighting: Shiki 4.6.0 grammars through its own incremental tokenizer (`src/renderer/src/lib/syntax-highlighting/`). TipTap code blocks use `lowlight`.
- The installed Orca asar contains `shiki` 26 times (Observed).

**Candidates.**

| Candidate | Latest | Date | Licence | Note |
|---|---|---|---|---|
| Streamdown | 2.8.1 | 2026-11-24 | Apache-2.0 | |
| remend | 1.5.1 | 2026-11-24 | Apache-2.0 | |
| react-markdown | 10.1.0 | 2025-03-07 | MIT | 21 months without a release |
| `unified` | 11.0.5 | 2024-06-19 | MIT | |
| `marked` | 18.4.1 | 2026-12-08 | MIT | |
| Shiki | 4.6.1 | 2026-12-07 | MIT | |
| `@pierre/highlights` | 0.7.0 (pre-1.0) | 2026-12-08 | Apache-2.0 | |
| highlight.js | 11.12.0 | 2026-08-12 | BSD-3-Clause | |
| lowlight | 3.3.0 | 2024-12-14 | MIT | |

What the primary sources say (Read):
- **Streamdown's design.** It is "a drop-in replacement for react-markdown, designed for AI-powered streaming". It parses content "into individual blocks, with each block memoized separately", so "Only blocks with changed content are re-rendered". It uses `remend`, `rehype-harden` and Shiki ([vercel/streamdown README and `content/docs/memoization.mdx`](https://github.com/vercel/streamdown)). Its peer range is `react ^18 || ^19` (`packages/streamdown/package.json`).
- **Shiki's two engines.** Shiki ships an Oniguruma engine, which "uses the compiled Oniguruma WebAssembly", and a JavaScript RegExp engine that "doesn't require loading a large WebAssembly file" ([Shiki regex engines](https://shiki.style/guide/regex-engines)).

**Fit, observed.** Streamdown 2.8.1, remend 1.5.1, react-markdown 10.1.0 and Shiki 4.6.1 all type-check under the strict settings. Shiki's `.d.ts` needs `lib: ["esnext"]`, because with `es2024` it fails on `Symbol.dispose` (TS2550 in `@shikijs/types/dist/index.d.mts:795`).

**Recommendation: Streamdown 2.8 with Shiki 4 on the JavaScript regex engine.**
- Streamdown packages, maintained, the same two ideas both references built by hand: block-level re-rendering (T3) and repair of unfinished markdown (Orca).
- The JavaScript engine keeps WebAssembly out of the renderer. That lets the Content Security Policy go without `'wasm-unsafe-eval'`, which matters under the Electron security checklist (Inferred).
- Wrap Streamdown in one `Markdown` component of ours, so swapping it later touches one file.

**Hands-on result: supports, with one refinement.**
- **No flicker of unfinished markdown.** In T3's web client I logged every DOM change of the streaming message (Observed: two runs, about 700 and 900 words). No sample ever showed a raw fence (```` ``` ````), raw bold (`**word`) or a raw table rule (`|---`) as text. Tables and lists appeared formatted.
- **Code is coloured as it appears.** A code block appeared already coloured (165 coloured spans in the first sample), or within 11 ms of its `<pre>` appearing (0, then 116 spans). That is the behaviour block splitting plus markdown repair must reproduce; Streamdown does both.
- **One highlighter for chat and diffs.** T3 renders chat code blocks as `<pre class="diffs">` with inline `style="color:…"` spans (Observed in the DOM): its chat code uses the same `@pierre/diffs` highlighter as its diffs. The refinement: give Streamdown's code block a component of ours that calls the same Shiki highlighter instance `@pierre/diffs` uses, so one theme and one grammar cache serve both (Inferred; not built).

**Strongest alternative: react-markdown 10.1 plus remend** (Orca). It is proven at scale. It loses because react-markdown has not released since March 2025 and has no block memoisation, which Orca had to add itself (Inferred). An own unified pipeline (T3) is the most controllable, but it is the most code to own.

**Reversibility: easy.** No ADR.

## 6. Diff rendering

**T3 Code and Orca.** Both use `@pierre/diffs` (Read).
- T3: catalog `1.7.0-beta.4`, used in `apps/web/src/lib/diffRendering.ts` and `components/DiffPanel.tsx`.
- Orca: 1.7.2, used in `components/native-chat/tools/diffs/NativeChatDiffCardBody.tsx`, with a worker pool in `native-chat-diff-worker-pool.ts`.
- The T3 asar contains `@pierre` 734 times and `diffs-container` 16 times (Observed).

**Candidates.**

| Candidate | Latest | Date | Licence |
|---|---|---|---|
| `@pierre/diffs` | 1.7.3 | 2026-12-08 | Apache-2.0 |
| `@codemirror/merge` | 6.13.0 | 2026-11-25 | MIT |
| `monaco-editor` (diff editor) | 0.58.0 | 2026-11-23 | MIT |
| `react-diff-view` | 3.3.3 | 2026-03-30 | MIT |
| `diff2html` | 3.8.6 | 2026-12-07 | MIT |
| `@git-diff-view/react` | 0.1.8 | 2026-10-15 | MIT |
| `diff` (jsdiff) | 9.0.0 | 2026-04-13 | BSD-3-Clause |

The `pierrecomputer/pierre` repository was pushed 2026-12-08 and has 69 open issues (Read: GitHub API).

What `@pierre/diffs` offers (Read: `packages/diffs/README` and `package.json`):
- inputs: "Diff file versions, patches, and arbitrary files";
- split or stacked layout, Shiki themes, a worker entry and React components;
- jsdiff by default, or an optional WebAssembly backend;
- peers `react ^18.3.1 || ^19`.

**Fit, observed.** `@pierre/diffs` 1.7.2 type-checks only after adding `@types/node` to the renderer's `types`. Its `ScrollSyncManager.d.ts:5` uses `NodeJS.Timeout` (TS2503 "Cannot find namespace 'NodeJS'"). With `"types": ["node"]` the check is clean. A one-line ambient shim would avoid putting Node types into the renderer (Inferred; not tried).

**Recommendation: `@pierre/diffs` 1.7.** Both references ship it in production, it shares Shiki with area 5, and its colours can follow our tokens through `--diffs-*` variables (area 2).

**Strongest alternative: `@codemirror/merge`.** It becomes attractive once the vision's editor arrives, if that editor is CodeMirror 6: then editable diffs and chat diffs would share one engine. It loses for Milestone 1, where diffs are read-only cards in a conversation (Inferred).

**Reversibility: easy to medium.** One `FileEditDiff` component. No ADR.

**Hands-on result: supports.** In the T3 desktop window, a file edit appears in the work log as its path plus an "Open diff" button. The diff opens in a side panel with stacked and split toggles and word-level highlighting of the change (Observed: `client-scratch/screens/t3d-12.png`, `t3d-13.png`). T3 uses no inline diff card; story 23 leaves inline versus side panel to the design session.

## 7. Drawing long lists fast

**T3 Code** (Read): Legend List, `@legendapp/list` 3.9.0 (catalog), used in `apps/web/src/components/chat/MessagesTimeline.tsx:68`, imported from `@legendapp/list/react`. The T3 asar contains `LegendList` (Observed).

**Orca** (Read):
- TanStack Virtual (`@tanstack/react-virtual` ^3.14.31) in `components/native-chat/viewport/virtualization/use-native-chat-transcript-window.ts`.
- Its own anchoring and measuring code spans that folder: about 10 files, including fallback anchor, retired measurements and kept row sizes.

**Candidates.**

| Candidate | Latest | Date | Licence |
|---|---|---|---|
| `@legendapp/list` | 3.9.4 | 2026-12-08 | MIT |
| `@tanstack/react-virtual` | 3.14.32 | 2026-12-03 | MIT |
| `react-virtuoso` | 4.18.24 | 2026-11-20 | MIT |
| `virtua` | 0.56.0 (pre-1.0) | 2026-11-25 | MIT |
| `react-window` | 2.5.5 | 2026-12-07 | MIT |

What the primary sources say (Read):
- **shadcn's Message Scroller does not virtualise.** It keeps real DOM rows with `content-visibility: auto` and "stays fast well into the thousands of turns". For larger transcripts it shows TanStack Virtual inside its viewport ([Message Scroller](https://ui.shadcn.com/docs/components/base/message-scroller)).
- **Legend List has chat features built in:** `alignItemsAtEnd`, `maintainScrollAtEnd` and `maintainVisibleContentPosition`, with web support from `@legendapp/list/react`. But its README still lists "[] React DOM implementation" as an open roadmap item, which contradicts its own web sections ([legend-list README](https://github.com/LegendApp/legend-list)).

**Fit, observed:**
- **All four type-check.** TanStack Virtual, Legend List (from `@legendapp/list/react`; the bare `@legendapp/list` has no export and fails with TS2307), react-virtuoso and virtua pass under the strict settings.
- **TanStack Virtual trips a React Compiler rule.** Oxlint's `react/incompatible-library` reports `useVirtualizer`: "This API returns functions which cannot be memoized without leading to stale UI", so React Compiler skips that component (`oxlint -A all -D react/incompatible-library --react-plugin src/check.tsx`). Under "every rule as an error" that is a lint error.

**Recommendation: Legend List 3.9, confirmed by a short spike before the transcript ticket.** It gives the chat behaviours Orca had to write itself, it is not flagged by the compiler rule, T3 ships it, and the same API exists on React Native (Inferred).

**Strongest alternative: TanStack Virtual.** It is the most used, it is the one shadcn's docs show, and Orca ships it. It loses on the compiler lint flag and on the anchoring code we would have to own.

**The spike.** Render one transcript of a few thousand mixed rows (markdown, code, diffs, collapsed tool output) with Legend List, TanStack Virtual and plain DOM with `content-visibility`, and measure scroll and streaming frame times in the real Electron window with Playwright. I have not measured performance (see "Not established").

**Reversibility: medium.** Kept inside one transcript component. No ADR.

**Hands-on result: supports Legend List for the chat behaviour, weakens it slightly on fast scrolling, and adds one metric to the spike.** All of this was observed in T3's web client, headless Chromium, not the Electron window.
- **Only a few rows exist at a time.** I opened one of Daniel's existing threads (106 items) read-only and recorded only numbers, no content. About 15 row frames were in the DOM wherever I scrolled. The rows sit absolutely positioned inside `.legend-list-content-container`.
- **Older history loads on demand.** Reaching the top loaded more history in pages: `scrollHeight` went from 6,147 to 25,876 px.
- **Estimated row heights shift the scrollbar.** While I scrolled, `scrollHeight` moved between 24,878 and 34,325 px as estimated heights were corrected.
- **Fast scrolling briefly shows gaps.** At 2,500 to 3,000 px per 16 ms wheel step, 3 of 80 samples showed rows covering only 21 to 51 % of the viewport. Otherwise coverage was 79 to 100 %, and 79 % is also the resting value at the bottom.
- **The stream follows until you scroll up.** The view followed the stream while I stayed at the bottom. When I scrolled up 700 px during streaming, the view stayed put while content kept growing (`scrollTop` 3,568 px throughout), and a "Scroll to end" pill appeared (Observed in the web client). The same pill appeared in the desktop window (Observed: `t3d-09.png`).
- **For the spike:** measure viewport coverage during fast scrolling, not only frame times. Plain DOM with `content-visibility` has no gaps by construction, so that comparison decides whether virtualisation is needed at Milestone 1 transcript lengths (Inferred).

## 8. The Electron build tool

**T3 Code and Orca** (Read):
- **Orca:** `electron-vite` ^6.0.0, with a large `electron.vite.config.ts` and many custom build plugins under `config/build-plugins/`.
- **T3:** neither tool. It builds with Vite+ (`vp`) and its own scripts (`apps/desktop/scripts/`), and packages with `electron-builder` 26.16.1.

**Candidates.**

| Candidate | Latest | Date | Licence |
|---|---|---|---|
| electron-vite | 6.0.0 | 2026-10-14 | MIT |
| Electron Forge (`@electron-forge/cli`, `plugin-vite`, `create-electron-app`) | 8.0.1 | 2026-09-29 | MIT |
| Electron | 45.6.1 | 2026-12-03 | MIT |
| Vite | 8.4.2 | 2026-12-08 | MIT |
| electron-builder | 26.18.0 | 2026-10-20 | MIT |

Maintenance signals (Read: GitHub API):
- `alex8088/electron-vite`: a single maintainer, last push 2026-10-14 (the 6.0.0 release), 70 open issues.
- `electron/forge`: the Electron organisation, pushed 2026-12-07, 262 open issues.

Primary sources (Read):
- **electron-vite 6.0** adds Vite 8 and Rolldown ([release v6.0.0](https://github.com/alex8088/electron-vite/releases/tag/v6.0.0)).
- **Forge 8** ([release v8.0.1](https://github.com/electron/forge/releases/tag/v8.0.1)):
  - "The Vite plugin is promoted to stable … covered by semver".
  - Main and preload bundles are emitted as `.cjs`.
  - New templates use oxlint and oxfmt.
  - The Forge repository itself builds with TypeScript 7 (PR #4322).
- **A contradiction in Forge's docs.** The [Vite plugin docs page](https://www.electronforge.io/config/plugins/vite) still shows the old "experimental" banner from v7.5.0.
- **Electron's ESM rule:** "Sandboxed preload scripts can't use ESM imports" ([Electron ESM docs](https://www.electronjs.org/docs/latest/tutorial/esm)).

**Fit, observed.** Two scratch projects, built but never launched. Both used Electron 45.6.1 and a React and Tailwind renderer. Results:

| | electron-vite 6.0.0 (`client-scratch/ev-app`) | Forge 8.0.1 (`client-scratch/forge-app`) |
|---|---|---|
| Build | `electron-vite build`: main, preload and renderer in about 2 s | `create-electron-app@8.0.1 --template=vite --typescript`, then `electron-forge package`: built and packaged a `.app` in about 29 s |
| Preload format | `index.mjs` with `import { contextBridge } from "electron"` when the package is `"type": "module"`. This breaks a sandboxed renderer. One config line (`rollupOptions.output.format: "cjs"`) produced `index.cjs`. | `preload.cjs` by default |
| TS 7.0.2 strict, `skipLibCheck: false` | Fails in `electron-vite/dist/index.d.ts(3,33)`: it imports types of its optional peer `@swc/core` (TS2307) | Fails in transitive `.d.ts` files: `@electron/osx-sign` needs `@types/debug`; `listr2`'s `.d.ts` needs a newer `@types/node` than 24 (`InspectColor`). After adding `@types/debug`, 1 error remained. |
| Template defaults | none (hand-written) | `typescript` ^6.0.3 (not 7), `skipLibCheck: true`, a `FusesPlugin` with hardened fuses, makers for zip, squirrel, deb and rpm |

**Recommendation: Electron Forge 8 with the Vite plugin.**
- It is maintained by the Electron project.
- Its Vite plugin is under semver now.
- Its default preload output suits the sandbox the security checklist requires.
- It ships the `@electron/fuses` hardening the checklist names.
- It already has makers for the installer the vision wants later.
- Its template must be raised to our standards: TypeScript 7, the strict tsconfig, no DevTools opened by default.

**Strongest alternative: electron-vite 6.** One config file, a faster dev loop, and Orca ships it. It loses on maintenance (one maintainer, no commit for eight weeks), on the ESM preload default, and on having no packaging. Packaging would need electron-builder as well.

**Reversibility: medium.** Configs and scripts, not application code. A short ADR closes open question 8 of `docs/research/code-quality-tooling.md`.

## 9. What Impeccable requires or assumes

What I read in [pbakaus/impeccable](https://github.com/pbakaus/impeccable): the README, and `SKILL.md`, `reference/live.md`, `live-setup.md`, `document.md`, `extract.md`, `foundations.md` and `craft-floor.md` under `.claude/skills/impeccable/`. I installed it nowhere.

Facts about the project (Read):
- Apache-2.0.
- Repository pushed 2026-12-08; releases `skill-v4.13.5` and `cli-v4.13.5` on 2026-12-08.
- npm `impeccable` latest 4.13.2 (2026-12-03).
- The skill's engine `VERSION` is 0.1.35.

What it assumes about the stack (Read):
- **Any web stack, no framework required.**
  - `document` writes a `DESIGN.md` whose YAML front matter holds tokens: colours, typography, rounded, spacing, components.
  - To find tokens it searches "CSS custom properties" first, then `tailwind.config.{js,ts,mjs}`. That is a Tailwind 3 file; in Tailwind 4 the tokens are CSS custom properties, which it reads first anyway.
  - It then looks at CSS-in-JS theme files and token JSON.
- **The `design-tokens` foundation check** passes when "a project colour custom property is defined and used through `var()`". The token file from area 2 does exactly that (Observed in `ev-app`'s build output).
- **Live mode needs a page a browser can open.** It requires "A running dev server with HMR (Vite, Next.js, Bun, etc.)". For a Vite single-page app it injects a script before `</body>` of `index.html`, which loads from a local helper at `http://localhost:8400`.
  - With a Content Security Policy present, it asks to add that origin to `script-src` and `connect-src`, guarded to development only.
  - Electron is not mentioned anywhere I read.
- **The detector** runs pattern rules on JSX and TSX, plus rendered-page rules (contrast, tiny text) when given a URL. Its `overused-font` rule names Inter as an example, so a stock shadcn font would be flagged.
- **The design hook** scans every UI file an agent edits. It runs outside model approval in Claude Code, and the README warns to review it.

What this means for the Client (Inferred):
- **The renderer must also run in a normal browser** from the Vite dev server, against a real or replayed Host, not only inside Electron. Otherwise live mode and the URL detector have nothing to open. The phone and browser Clients need the same thing, so it costs nothing extra. It rules out a renderer that calls Electron's preload API directly: the bridge stays behind an interface with a browser implementation.
- **A dev-only CSP allowance for `localhost:8400`** must be possible in the renderer's development build. It must never reach a packaged build.
- **Tokens in one CSS file** (area 2) are what Impeccable reads and writes back. It needs no particular component library.
- **Its hook and telemetry** are Daniel's call when he installs it for the design session; nothing in the stack depends on them.

## 10. The prompt box

The spec puts multi-line prompts (story 32), pasted images (33), file mentions picked from a list (34), the slash-command menu (35) and follow-ups while Claude works (37) in Milestone 1. The question is whether a first, plain prompt box can grow into all of that or has to be replaced.

**T3 Code** (Read):
- **Editor:** TipTap. `apps/web/src/components/ComposerPromptEditorTiptap.tsx` is 2,432 lines and uses `@tiptap/core`, `@tiptap/react`, `@tiptap/starter-kit` and `@tiptap/pm`.
- **Triggers:** detected by a pure function, `detectComposerTrigger(text, cursor)` (`apps/web/src/composer-logic.ts:284`). `apps/web/package.json` has neither `@tiptap/suggestion` nor `@tiptap/extension-mention`.
- **Menus** are rendered outside the editor (`components/chat/ComposerCommandMenu.tsx`, `composerSlashCommandSearch.ts`).
- **Queued follow-ups:** there are bindings such as `mod+shift+enter` → `thread.steerQueuedMessage` (`packages/shared/src/keybindings.ts:101`).

**T3 Code** (Observed in the web client; the desktop window looked the same):
- **The prompt box** is `div.tiptap.ProseMirror.composer-tiptap`, `contenteditable`, `role="textbox"`, with a `max-h-52` and its own scroll.
- **Mentions:** typing `@greet` opened a listbox above the box (`data-slot="command-list"`, `role="listbox"`, inside a scroll area) that offered `greet.ts` and `README.md`. Enter turned the mention into an atomic chip: a React node view, `span.node-composer-mention` with `contenteditable="false"`. With only `@` and two letters typed, the same menu also offered other threads and Models; I record only that structure, not their titles.
- **Slash menu:** typing `/` opened a list of 96 options: T3's own commands such as `/model`, plus the skills and commands of the installed Claude Code.
- **A pending request reuses the box.** While a permission was pending, the placeholder became "Send feedback to decline this request". While a question was open, it became "Type your own answer, or leave this blank to use the selected option".

**Orca** (Read; not observed, see the hands-on section):
- **Editor:** TipTap (`src/renderer/src/components/native-chat/composer/editor/NativeChatPromptEditor.tsx`, `EditorContent` from `@tiptap/react`).
- **Chips:** pills for files, images, skills and bots (`NativeChatFileReferencePill.tsx`, `NativeChatImageReferencePill.tsx`, `NativeChatSkillPill.tsx`).
- **Triggers:** detected by pure functions in `src/shared/native-chat/input/composer/native-chat-composer-autocomplete.ts` (`deriveComposerAutocomplete`, `matchMentionTrigger`). The menus live in `composer/pickers/NativeChatAutocompleteMenus.tsx`. `package.json` has no `@tiptap/suggestion` either.
- **Queued follow-ups:** cards in `native-chat/queue/`.
- **The neighbourhood:** `composer/AGENTS.md` lists eight neighbours the composer must be checked against. One of them: the question card "replaces the composer".

**Candidates** (npm registry, 8 December 2026):

| Candidate | Latest | Date | Licence | Strict type-check |
|---|---|---|---|---|
| Plain `<textarea>` plus a popover menu | (platform) | n/a | n/a | n/a |
| shadcn Prompt Input pattern | copied code | Oct 2026 | MIT | not run |
| TipTap (`@tiptap/core`, `react`, `pm`, `suggestion`, `extension-mention`, `starter-kit`) | 3.35.2 | 2026-12-07 | MIT | passed |
| Lexical / `@lexical/react` | 0.54.0 (pre-1.0) | 2026-12-02 | MIT | passed |
| CodeMirror 6 (`@codemirror/view` 6.44.2, `@codemirror/autocomplete` 6.20.4) | 6.44.2 | 2026-11-26 | MIT | passed |
| `react-textarea-autosize` | 8.5.9 | 2025-03-30 | MIT | not run |

- **Strict type-check** (Observed: `client-scratch/pbcheck`, TS 7.0.2, the strict tsconfig with `skipLibCheck: false`, exit 0). The test held a TipTap box with a `@` mention suggestion, a Lexical plain-text box and a CodeMirror box with a `/` completion source.
- **shadcn Prompt Input** is "an Input Group with a textarea, an attach button, the Model Selector menus and a send button". Files show as Attachment chips above the text; "Enter sends the message. Shift+Enter adds a new line." Its page documents no mentions and no slash menu (Read: [Prompt Input](https://ui.shadcn.com/docs/ai-elements/base/prompt-input)).

**Recommendation: a plain `<textarea>` inside our own `PromptBox` component, with the seams in place from the start** (Inferred). Milestone 1 should build these parts:
- **The box itself.** An auto-growing textarea: Enter sends, Shift+Enter adds a line, native undo, input method and accessibility.
- **`detectTrigger(text, caret)` as a pure, tested function.** It returns `@` or `/`, the query and the range. This is exactly the seam both references use, so the menu logic never depends on the editor.
- **One `PromptMenu` component outside the editor.** It is fed by the trigger and by lists that come from the Host: files, slash commands and skills. Choosing an entry replaces the range with text such as `@greet.ts` or `/model`. Plain `@path` text is how Claude Code itself reads file mentions, so the Host can pass the text through unchanged.
- **An attachments row above the text.** It is filled from paste, drop and a file picker, like the Prompt Input pattern and T3. Images never live inside the text.
- **What the box submits:** `{ text, attachments }`. Queued follow-ups (story 37) are Client state around the box, not part of the editor.

With those parts, mentions, the slash menu and pasted images are additions. A move to TipTap later, for atomic chips or inline formatting, changes only the inside of `PromptBox`.

**Strongest alternative: TipTap 3 from day one.** Both references use it. It gives atomic mention chips and inline image pills, and it type-checks cleanly. It loses for Milestone 1 for four reasons:
- No story in the spec needs chips: a picked `@path` as text satisfies story 34.
- Its cost is visible in both references: a 2,432-line composer file in T3, and a composer folder with its own rules file in Orca. Against our 300-line file limit, that is many small modules to own.
- A textarea is driven reliably by Playwright and by input methods.
- Neither reference uses TipTap's own suggestion plugin, so TipTap adds nothing to the menu part.

Lexical is pre-1.0. CodeMirror 6 is a code editor, a fit for the later code editor rather than for prose prompts.

**Reversibility: medium, no ADR**, if Milestone 1 builds the seams above. Without them (menu logic inside textarea event handlers, images pasted as data inside the text), moving to TipTap becomes a rewrite of the box.

## Hands-on pass in T3 Code and Orca

**How it went.**
- **Covered windows do not repaint.** Daniel was working at the Mac, and the T3 window lay fully behind Ghostty and Chrome. Chromium stops painting a fully covered window, so cua-driver's window captures came back frozen, and background clicks and typing showed no change (Observed: `t3-02` to `t3-05`).
- **Two foreground clicks may have missed T3.** Before I stopped to ask, I made two foreground test clicks at about 14:29 to 14:31, at screen points about (636,128) and (940,403). They were meant for T3; if the window switch was not complete, they landed in Ghostty or Chrome. No typing went to either. Daniel may want to check.
- **My background typing reached a draft of Daniel's.** The background typing test ("hello") did land in the unsent draft of a new thread in Daniel's dm_bench project in T3. I cleared it during the visible pass (`t3d-01.png`).
- **Option B: T3's own web client, headless.** I minted a pairing token (`t3 pair --ttl 30m --label dm-bench-investigator`) and drove T3's web client in headless Playwright Chromium against the running T3 server. It runs the same renderer code (`apps/web`) as the desktop window. Findings marked "web client" come from there.
- **Option A: a short visible pass in the desktop window**, from 14:40 to 14:49, with Daniel's go-ahead. I checked that T3 was frontmost before and after every typing action. I stopped early: one prompt landed in the T3 window outside the composer, because a long tool output had shifted the layout. It sent nothing, and T3 binds no plain-letter shortcuts (`packages/shared/src/keybindings.ts`). I then released the screen to Ghostty.

**My test Session in T3** (Claude Code as the Harness, Model Claude Haiku 5.5, permission mode Supervised).
- **Project.** Added with `t3 project add` on `client-scratch/app-test-project/`: a git repo with `README.md`, `greet.ts`, `util.py` and a 400-line `big.txt`.
- **Turns.** Five prompts: a markdown answer with headings, a list, a table and TypeScript and Python code; a long answer with a Rust block and a table; an edit of `greet.ts` plus `cat big.txt`; a multiple-choice question; a subagent followed by a long answer.

**What I saw.**
- **The desktop window and the web client render alike.** Same layout, markdown, tables, code colours and work log (Observed: `t3d-02.png` against `web-t3-stream-18.png`).
- **Streaming text and code colour.** See area 5 for the details: text arrives in chunks of about 500 characters, with no raw markdown visible at any time, and code blocks coloured on arrival (web client).
- **Following the stream.** The view follows while you are at the bottom. Scrolling up stops it, and a "Scroll to end" pill appears (web client; the pill also in the desktop window).
- **Permission request.** It sits inline on the tool row as "Waiting for approval", with Decline, Approve and a "…" menu (Cancel, "Always allow this session"). The composer turns into the decline-note field, and the sidebar shows "Approval" (desktop window, `t3d-04-6.png`, `t3d-05.png`). A subagent's request appears under the subagent's row (web client, `web-t3-22-now.png`).
- **Question.** A card docks above the composer with a radio list and number keys 1 to 3. The composer becomes the free-text answer field, and the sidebar shows "Input". A single question sends on click, and afterwards it collapses to one row, "Which language file should I add next? Rust" (web client, `web-t3-12-question.png`, `web-t3-13-picked.png`).
- **Work log.** After a turn, the steps collapse into "Worked for 1m 0s >". Inside, one row per step: thinking, Read, the command and the edit, each expandable (desktop window, `t3d-07.png`, `t3d-08.png`).
- **Long tool output.** The 400-line `cat` output expands into an inner scroll box with the command highlighted on top. It scrolls on its own, inside the transcript, and "Scroll to end" jumps to its tail (desktop window, `t3d-09.png`, `t3d-11.png`).
- **Diff.** See area 6: a path plus an "Open diff" button, and a side panel with `@pierre/diffs` (desktop window).
- **Subagent.** A row "List project folder files – Running" sits under the turn, and the right panel shows "Lineage · 1 running". Clicking it opens the subagent's own read-only view as a tab: "Subagent of …", its work log, its result and "Settled". After the run it moves under "Previous agents" (web client, `web-t3-22-now.png`, `web-t3-25-subagent.png`).
- **Fast scrolling through a long conversation.** See area 7. I measured numbers only, in one of Daniel's existing threads, read-only.

**Library claims checked in the running DOM** (web client):
- **Base UI under shadcn (area 3):** shadcn `data-slot` attributes (`sidebar-wrapper`, `sidebar-inset`, `command-list`, `scroll-area-viewport`).
- **Legend List (area 7):** `.legend-list-content-container` with absolutely positioned row frames inside `.messages-timeline-scroll`.
- **`@pierre/diffs` highlighter in chat (area 5):** `pre.diffs` with inline-coloured spans for chat code.
- **TipTap (area 10):** a `.tiptap.ProseMirror` prompt box with React node-view mention chips.

**Orca: not observed.**
- **A web client exists.** The running Orca (pid 55752) serves its own web client on `127.0.0.1:6768`: `curl` returned an HTML page titled "Orca Web" (Observed).
- **No way to pair without the screen.** Pairing a browser needs an `orca://pair` code. I found no CLI command that mints one for the running desktop app: `orca --help` lists `serve --mobile-pairing`, which starts a separate runtime, and `environment add --pairing-code`, which consumes a code. The source shows the web-client URL built from a pairing URL (`src/main/runtime/rpc/server/runtime-rpc-pairing-types.ts:147`). Minting one needs Orca's own window, and I had released the screen.
- **Covered by reading.** Orca is covered in areas 4 to 7 and 10 by reading only. That includes:
  - streamed text paced and revealed word by word (`markdown/use-native-chat-paced-text.ts`, `comment-markdown-word-fade`);
  - tool output truncated until expanded (`tools/lines/NativeChatToolOutput.tsx`, `truncateToolDetail` in `src/shared/native-chat/tools/native-chat-tool-summary.ts`);
  - inline diff cards (`tools/diffs/NativeChatDiffCardBody.tsx`);
  - a question card that replaces the composer (`composer/AGENTS.md`).

**Effect on areas 4 to 7.**
- **4 (state):** supports.
- **5 (markdown):** supports, and refines it: one shared highlighter for code blocks and diffs.
- **6 (diffs):** supports.
- **7 (long lists):** supports Legend List for following, anchoring and paging. It weakens it slightly on fast-scroll gaps, which the spike must measure against plain DOM with `content-visibility`.

No recommendation changed.

---

## Decisions research cannot prepare

These need Daniel. `CODING_STANDARDS.md` says loosening any check needs his explicit go-ahead, so I only report what I observed.

1. **"Every Oxlint rule as an error" is impossible as written.**
   - `oxlint -D all --import-plugin` on one file with a named export and one with a default export reported both `import/no-named-export` and `import/no-default-export`: no module can satisfy both.
   - On the candidate code it also enforced rules that forbid ordinary React:
     - `react/react-in-jsx-scope` (16 hits on 60 lines), though React 19's automatic JSX runtime needs no React import;
     - `react/jsx-filename-extension`, which rejects `.tsx`;
     - `react/forbid-component-props`, which forbids `className` on components;
     - `react/jsx-props-no-spreading`;
     - `react/no-multi-comp`;
     - `eslint/no-ternary` and `oxc/no-optional-chaining`.
   - (Observed: oxlint 1.97.0 on `client-scratch/tscheck/src`.) The rule set has to name the rules that stay off, each with its reason. That is a decision for the code-quality ticket, and it shapes every Client file.
2. **`skipLibCheck: false`** is open question 5 of the code-quality research. Observed costs:
   - it excludes React Aria;
   - it puts `@types/node` into the renderer for `@pierre/diffs`, or needs a shim;
   - electron-vite needs `@swc/core` types;
   - Forge needs `@types/debug` and a newer `@types/node`.
3. **Base UI or Radix.** Both pass. This is taste and direction, not evidence; I recommend Base UI.

## What I could not establish

- **Performance.** I measured no frame times for any candidate library. For T3 I measured row counts, viewport coverage and scroll behaviour in headless Chromium (area 7). These are not Electron frame times, and headless rendering may differ from the GPU-backed window.
- **Orca's running behaviour.** Not observed, because its web client could not be paired without its window (see the hands-on section). Everything about Orca's rendering is read from source.
- **Parts of T3 seen only in the web client:** streaming, the question card, the subagent view and fast scrolling. The desktop window showed the same layout for everything I compared, so I expect the same behaviour, but that is not established.
- **Pasted images and queued follow-ups** were not tried in either app.
- **Clones vs installed apps.** I did not pull the reference clones (the brief forbids changes there). They are from 8 December 2026, the same day as the installed apps, and the asar greps matched the clones' libraries.
- **Under tsrs.** I ran no candidate under `tsrs`; only TypeScript 7.0.2 and `oxlint-tsgolint` 7.0.2009.
- **Dev mode.** Neither scratch project ran in dev mode with HMR, and neither window was opened. Playwright against either build was not tried.
- **Shiki's CSS-variables theme** driving code colours from our tokens was not tried.
- **Messy primary sources.** Legend List's README contradicts itself on React DOM. Forge's docs page contradicts its v8 release notes on "experimental". Both are noted above.

## Everything I left on the machine

- **`~/Projekte/dm_bench-check/stack/client-stack.md`**: the working copy of this file. The version in the repository is `docs/research/client-stack.md`.
- **`~/Projekte/dm_bench-check/stack/client-scratch/`** (about 88 MB, almost all of it screenshots):
  - `screens/`: 203 PNG screenshots from the hands-on pass. Some show Daniel's T3 sidebar, with his thread titles. They must stay out of the repository, and can be deleted once the parent has looked at them.
  - `app-test-project/`: the test git repo. `greet.ts` is modified by Claude's edit, uncommitted.
  - `pw/`: the Playwright driver scripts. I deleted its `node_modules/` and its browser profile, which held the T3 session cookie.
  - `pbcheck/`: the prompt-box type-check, with `node_modules/` deleted.
  - `snap.sh` and `front.sh`: helpers for cua-driver and for reading the frontmost app.
  - `npmver.sh`, a registry lookup script.
  - `asar_peek.py`, which reads `app.asar` headers without extracting.
  - `tscheck/`: the type-check and lint experiment, including eight shadcn `base-nova` registry files in `src/ui/`.
  - `ev-app/`: the electron-vite build.
  - `forge-app/`: the Forge template plus my renderer. I replaced the template's `author` field, which it had filled from git config, with `"scratch"`, and deleted the `.git` folder the template had created.
  - I deleted every `node_modules/` and build output (`out/`, `.vite/`), including the packaged `forge-app.app`.
- **The pnpm content store** (pnpm's default store location) now holds the packages installed for these experiments. Nothing was installed globally.
- **Repository clones made by `fetch_content`** of `vercel/ai-elements`, `vercel/streamdown` and `pierrecomputer/pierre`, under the system temp folder (`$TMPDIR/pi-github-repos/`).
- **The Electron download cache** `~/Library/Caches/electron/…/electron-v45.6.1-darwin-arm64.zip` already existed (timestamp 14:13 today) and was reused, not written by me.
- **Processes:** none left running by me. The Playwright driver and its headless Chromium are stopped. T3 Code and Orca were already running before I began and are still running; I started and quit neither. Ghostty is back in front.
- **T3 Code records:**
  - **Project and thread removed.** My Project "app-test-project" and its thread are gone (`t3 project remove --force`, which deletes only that Project and its threads). T3's event log in its data folder may still hold events about them, for its bounded replay window (Read: `docs/research/t3-code.md` §4.3).
  - **Pairing.** The pairing token was used once and is gone (`t3 auth pairing list`: none active). The browser session it created (label `dm-bench-investigator`) is revoked (`t3 auth session revoke`).
  - **Draft.** The "hello" I typed into Daniel's dm_bench draft is cleared.
  - **Daniel's long thread.** I opened one of his long threads read-only in the web client; T3 may have updated its read state.
- **Claude Code records** of my test Session, written by Claude Code itself and left in place: the folder under `~/.claude/projects/` named after the encoded path of `client-scratch/app-test-project`. It holds the session transcript (`2c8f2086-….jsonl`), a subagent transcript and its meta file, `custom-title.json`, and an empty `memory/` folder.
- **Orca records:** none. I added no Project and ran no Session in Orca.
- **cua-driver:** two named sessions, `inv-client` (expired) and `inv-client2` (it idles out after five minutes). The cua-driver daemon was already running and stays up.
- **Unchanged:** the DM Bench repository, `~/Projekte/dm_bench-reference/`, both installed apps, and the Host investigator's files (`host-stack.md`, `host-scratch/`).
