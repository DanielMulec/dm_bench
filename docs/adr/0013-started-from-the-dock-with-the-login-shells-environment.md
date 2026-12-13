# The Bench is started from the Dock and runs Claude Code with the login shell's environment

In Milestone 1, one documented command builds the Bench as a Mac app in a fixed place on the user's Mac, and the same command replaces it with a newer build. The user starts that app from the Dock. Daniel decided this on 13 December 2026: he starts the Bench from the Dock and never by a command.

An app that macOS starts from the Dock or the Finder does not get the environment of the user's terminal. The environment is the set of variables a program receives at its start, among them `PATH`, the list of folders in which programs are looked up. So at every start the Bench asks the user's login shell for its environment, and Claude Code runs with that environment. The login shell is the shell set for the user's account, started so that it reads the user's own setup files. On Daniel's Mac it is zsh. This is how the Bench finds the Claude Code that the terminal finds (ADR 0003, story 57), and how the user's hooks and MCP servers get the variables they have in the terminal.

The window does not wait for the shell. If the shell does not answer, the Bench says so and starts no Session. It does not guess where Claude Code is.

## What was checked

A test app of one shell script was started through the Finder on Daniel's Mac on 13 December 2026, with Low Power Mode off.

- The app got 15 variables, `PATH=/usr/bin:/bin:/usr/sbin:/sbin` and the working folder `/`. It did not find `claude`.
- `/bin/zsh -ilc env`, run from inside that app, returned the terminal's `PATH`, on which `claude` was found. From a shell with the same four-folder environment it took 39 to 51 ms in 10 runs. The limit for the start (at most 360 ms without battery saver) stays as it is.
- Claude Code 2.1.346, called from that app by its full path, was signed in.

## Considered options

- **A start from a terminal.** `docs/research/host-stack.md`, section 5, assumed it and left the start from the Dock to the installer milestone (#21). Daniel decided otherwise, so Milestone 1 solves it and #21 no longer has to.
- **Finding `claude` without the shell.** The Bench runs the Claude Code that the terminal finds and no other copy, also not the one inside the SDK (ADR 0003, spec "Route"). Pointed at no copy, the SDK runs its own copy and says nothing. On 6 December the shell's `PATH` held two copies of Claude Code, 2.1.337 and a leftover 2.1.222.

T3 Code reads the shell's environment in a part of its own, of 2,486 lines with Windows included. Those lines were counted, not read. How Orca finds Claude Code when it is started from the Dock was not looked at.

## Consequences

- Which part asks the shell is open. The Host imports nothing from Electron and will later be started by something other than the app (#20). A Host started that way also gets a minimal environment.
- An API key that the shell sets counts as set in the Bench's environment. The question of story 62 then applies, and until it exists the Host starts no Claude Code process.
- The shell's environment can hold secrets. A check puts a marked fake value into it and finds it nowhere: not in the store, not in a log, not in a message to a Client.
- `open` from a terminal hands the terminal's environment to the app. A check of this behaviour therefore starts the app through the Finder or the Dock.
- The app that Daniel starts from the Dock and a development start keep their data apart, so that work on the Bench never touches his Sessions.
- Replacing the built app while it runs a Session is not thought through. The ticket decides what the build command does then.
- There is still no installer, code signing or auto-update. The build probe's app carried an ad-hoc signature, which added 0.8 s to the very first launch after install (ADR 0010).
- Not checked: a click on the Dock itself, an Electron app, Low Power Mode, a slow shell setup, and a shell other than zsh. Also not checked: whether macOS asks again for access to protected folders such as Documents after each new build, because the app has no lasting signature. The ticket (#30) finds out first.

The facts behind this are in issue 1, in the comment of 13 December 2026, and in `docs/research/claude-code-terminal-check.md`, finding L1. `docs/research/host-stack.md`, section 5, is superseded on how the Bench is started.
