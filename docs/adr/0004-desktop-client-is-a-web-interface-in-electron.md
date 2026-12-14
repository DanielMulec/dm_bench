# The desktop Client is a web interface in Electron

The desktop Client is built with web technology and wrapped as a desktop app with Electron. Our Host is TypeScript and Electron runs that directly, one web interface can serve macOS, Linux and Windows, and the editors we are likely to want later run in a web view.

## Considered options

- **A native macOS app in Swift.** It has the best feel on the Mac, but every other platform would need its own app.
- **Tauri.** It is smaller because it uses the system web view, but its backend language is Rust, so the TypeScript Host would run as a separate process beside it.

## Consequences

- The app is larger and uses more memory than a native one, because Electron ships its own browser engine.
- Electron does not run on phones. The phone Client reuses the web interface in a different wrapper, chosen in the milestone that brings the phone Client (#7). That milestone has had no number since 7 December 2026; until then it was milestone 2. DM Bench first covers what the Claude Code terminal does: issue #2 collects what Milestone 1 leaves out, and the issue of the phone Client is blocked by it.
