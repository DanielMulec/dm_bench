# React is the UI framework of the Client

The Client's interface is written in React 19.3. Every library we chose for showing a conversation is made for React first or for React only: the shadcn/ui components, Streamdown for markdown, `@pierre/diffs` for diffs and Legend List for long lists. The editors we are likely to want later (Monaco, CodeMirror, TipTap) have mature React versions too. T3 Code and Orca both use React.

## Considered options

- **Solid 2.0.** It updates the screen in finer steps, which suits text that streams in. Its version 2.0 was three weeks old at the decision, and none of the component, diff or list libraries above ships a Solid version.
- **Svelte and Vue.** Both lose for the same reason: the libraries above would have to be replaced or rewritten.

## Consequences

- This is the Client's hardest choice to reverse: every file that draws something depends on it.
- The Client's state and its handling of Host messages live in a module that does not import React. React is confined to the files that draw.
- React 19.3.1 with its type files passes our strictest type check with zero errors, library type files included (`skipLibCheck: false`).
- Several Oxlint rules forbid ordinary React 19 code, for example `react/react-in-jsx-scope` and `react/jsx-filename-extension`. These two came to Daniel as requests of their own in the toolchain ticket (`CODING_STANDARDS.md`, "Asking for a loosening"), before any React code existed, and he granted both on 13 December 2026: `react/react-in-jsx-scope` is off, and `react/jsx-filename-extension` is set to allow JSX in `.tsx` files (`docs/rule-decisions.md`, requests 20 and 21). A further rule that forbids ordinary React code comes to him the same way.
- Legend List has the same interface on React Native. That keeps a native phone app possible later, beside the web interface in a wrapper that is chosen later (ADR 0004).

The research behind this is in `docs/research/client-stack.md`, section 1.
