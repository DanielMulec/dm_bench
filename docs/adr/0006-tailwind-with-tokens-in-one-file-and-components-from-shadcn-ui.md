# Tailwind with all design tokens in one file, and components copied from shadcn/ui on Base UI

The Client is styled with Tailwind CSS 4.3. Every design token (each colour, font, spacing step and corner radius) is a CSS custom property in one file, `tokens.css`, and Tailwind's classes read those properties. Changing the Bench's look therefore means changing one file.

Components start from shadcn/ui on Base UI, the library of unstyled, accessible building blocks such as dialogs and menus. We copy a component in when a ticket needs it and rewrite it until it passes our checks. The AI Elements and chat components of shadcn/ui serve as patterns, and we feed them from our own messages.

T3 Code and Orca both use Tailwind 4 with tokens as CSS custom properties, and both build on shadcn/ui.

## Considered options

- **CSS Modules with the same custom properties and no framework.** It adds no dependency, and the token file would be identical. But shadcn/ui, Streamdown and AI Elements all ship Tailwind class names, which we would have to rewrite.
- **shadcn/ui on Radix.** It is as mature, it is Orca's choice, and it passes our strict type check. Base UI has been shadcn/ui's default for new projects since July 2026 and is T3 Code's choice, so new patterns appear there first.
- **React Aria.** Its own type files fail our strict type check with six errors.
- **The `ai` package of Vercel's AI SDK, which the AI Elements patterns assume.** Its message types are Vercel's model. The Client draws what the Host sends, so we map the Host's messages to a view model of our own and leave the package out.

## Consequences

- Leaving Tailwind later is hard, because its class names sit in every component. The tokens stay cheap to change.
- Copied components do not pass our checks as shipped. In eight downloaded files Oxlint reported 733 problems, and `sidebar.tsx` alone has 730 lines against our limit of 300. Each component is rewritten when it comes in. It keeps shadcn/ui's token names, so that the theme stays one file.
- The copied code is ours. Moving from Base UI to another library of building blocks means rewriting one wrapper at a time; the places that use a wrapper stay unchanged while its properties stay.
- shadcn/ui's code is MIT-licensed and made to be copied. ADR 0001 forbids copying from T3 Code and Orca and does not cover it.
- The Bench's own look, designed at the end of Milestone 1, is made in the token file. The Impeccable design skill reads CSS custom properties first.
- `@pierre/diffs` draws inside a closed-off part of the page that Tailwind's classes do not reach. It reads its colours from custom properties, which can point at our tokens. This is not tested yet.

The research behind this is in `docs/research/client-stack.md`, sections 2 and 3.

## Note, 13 December 2026

Since ADR 0011 the Host sends each Client ready items and not Claude Code's own messages. Where this record says "we map the Host's messages to a view model of our own", read: the view model is built from those items. The decision itself is unchanged.
