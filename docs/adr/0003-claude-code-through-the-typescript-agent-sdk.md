# Drive Claude Code through the TypeScript Agent SDK and the user's own install

The Host drives Claude Code through Anthropic's TypeScript Agent SDK, pointed at the user's installed, unmodified `claude` and the login it already has. DM Bench never reads, stores or forwards credentials and offers no sign-in of its own.

## Considered options

- **The CLI's streaming JSON mode.** It emits the same events, but the channel for answering permission prompts and stopping a turn is undocumented.
- **The Python Agent SDK.** It lags the TypeScript SDK and lacks some mid-session controls.
- **The Agent Client Protocol adapter.** It is maintained by a third party and wraps the TypeScript SDK anyway.

## Consequences

- The Host is a TypeScript process.
- The SDK changes almost daily, so the Host pins a version and checks for features before using them.
- An `ANTHROPIC_API_KEY` in the Host's environment silently replaces the user's subscription login.
- Using a subscription this way rests on Anthropic's statement that its rules do not prevent "an end user from signing in to the unmodified Claude Code binary with their own Claude subscription". Anthropic has not confirmed that this covers a desktop app like DM Bench; we are asking them.

The research behind this is in `docs/research/driving-claude-code.md`.
