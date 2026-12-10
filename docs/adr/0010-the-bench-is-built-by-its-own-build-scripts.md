# The Bench is built and packaged by its own build scripts

The Bench is built by scripts of our own. Vite 8 builds the window's code (the renderer). Rolldown builds Electron's main process, the preload script and the Host. `@electron/packager` packs the app.

A probe measured the running app as four tools built it. The tools make no difference to its speed; only their default settings do. With scripts of our own (about 110 lines in the probe), every setting is visible and ours. Both losses the probe found came from a default that nobody had chosen: electron-vite leaves the window's code unminified, and Electron Forge's template switches cookie encryption on, which led to a macOS password dialog.

## Fixed settings

Each one was measured in the running app.

- **The code is split into pieces.** One large file costs 65 to 71 ms at start and 37 MiB of memory.
- **The code is minified.** Unminified code costs 10 to 31 ms at start and 5 MiB.
- **Shiki loads a language when it is needed.** Loading all of them at start costs 12 ms.
- **The renderer is loaded from `file://`.** The custom protocol with a code cache that T3 Code uses was 19 to 21 ms slower to the first picture.
- **The renderer sandbox is on.** It makes the app faster: without it the start takes 47 to 67 ms longer and uses about 6 MiB more.
- **The security settings without a measurable cost are on:** context isolation, no Node in the renderer, web security, a Content-Security-Policy, and the WebSocket's token and Origin check.
- **The cookie-encryption fuse is off.** It costs no time, but it creates a keychain item and brings a password dialog whenever the app's signature changes.

Three settings showed no measurable difference and are free to choose: packing the app's files into one archive (asar), the module format of the main process, and Node's compile cache.

## Considered options

- **Electron Forge 8 with its Vite plugin.** It equals own scripts in start, frames, processor use and memory. The Electron project maintains it, and it brings the development start and the installer steps ready-made. Its template defaults (among them cookie encryption switched on) would have to be found and overridden.
- **electron-vite 6 with electron-builder (Orca).** With its defaults it is 15 to 18 ms slower at start and uses 5 MiB more, because of the unminified code. With minifying switched on it should match the others; that was not built. It has one maintainer and no packaging of its own.
- **Rsbuild for the renderer.** It is as fast as Vite.

## Consequences

- We write the development start ourselves: a Vite development server plus Electron, with an allowance in the Content-Security-Policy that exists only in development. Later we write the installer step too. Forge would have brought both. How fast a build and a reload are in development was not measured.
- Signing waits for the installer milestone. An ad-hoc signature of the whole app added 0.8 s to the very first launch after install. Signing with an Apple developer identity could not be tested.
- The fuses that cost nothing (for example the check that the packed app is unchanged) alter the app's binary, which then needs a new signature. They are set together with signing, at the installer milestone.
- The probe ran a test app on one Mac with a 60 Hz display and Electron 45.6.1. A setting is measured again when the real Bench gives a reason to doubt it.
- The probe's times were measured with macOS Low Power Mode on. Without it the test app starts in about 320 ms instead of about 550 ms. The comparisons between tools and settings hold, because every variant ran in the same state. See `docs/research/app-feel.md`, section 2.
- This closes open question 8 of `docs/research/code-quality-tooling.md`.

The research behind this is in `docs/research/build-tool-performance.md`. Its section 5 is the record of each security item that `CODING_STANDARDS.md` asks for.
