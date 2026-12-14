# DM Bench

One graphical interface for coding agent CLIs such as Claude Code, Codex, Antigravity and Pi. The CLIs run on your own machine with your own logins. DM Bench shows what they do and never displays a terminal.

**Status: early.** So far this repository holds the vision, research, first decisions, and the workspace with its automated checks. There is no runnable app yet. The first milestone is using Claude Code through DM Bench on macOS.

DM Bench is an independent project, built in public. It is not affiliated with or endorsed by Anthropic, OpenAI, Google or any other maker of the tools it works with.

## Set up and check a fresh clone

DM Bench is developed on macOS. A fresh clone needs two programs on the machine: [pnpm](https://pnpm.io) 12, and [gitleaks](https://github.com/gitleaks/gitleaks), which scans for secrets.

```sh
brew install pnpm gitleaks
git clone https://github.com/DanielMulec/dm_bench.git
cd dm_bench
pnpm install
pnpm check
```

- `pnpm install` downloads Node 24.23.0 for this folder only, installs the tools, and points git at the hook in `.githooks/`. Node 24 is the version inside Electron, which will run the Bench. A Node that is already on the machine is not touched and not used.
- `pnpm check` runs every check and stops at the first that fails. The same command runs before each commit and on GitHub for the newest commit of every push.
- A commit is refused while the files in the folder differ from what is staged: the checks read the folder, and git commits what is staged, so the checks would otherwise judge something other than the commit. There are three ways out: stage the other changes too, remove them, or set them aside for the commit with `git stash push --keep-index --include-untracked` and bring them back with `git stash pop`.
- `pnpm format` formats the code and the settings files.
- One more check runs on GitHub only: it compares the code with the sources of T3 Code and Orca, from which no code is taken. [`docs/checks.md`](docs/checks.md) says why it is not a step of `pnpm check`.

The repository is a pnpm workspace with three packages: `packages/contract` (every message between Host and Client), `packages/host` (the Host, which owns every Project and Session and runs the Harnesses; Claude Code is connected in ticket 4, until then only the tests' stand-in runs in it) and `packages/client` (the window, still empty). `tools/` holds the code of the checks themselves.

[`docs/checks.md`](docs/checks.md) lists every check, and for each one that is not on yet, the ticket that switches it on.

## Where things are

- [`docs/VISION.md`](docs/VISION.md): what this is meant to become.
- [`GLOSSARY.md`](GLOSSARY.md): the words the project uses.
- [`docs/adr/`](docs/adr/): decisions and the reasons for them.
- [`docs/research/`](docs/research/): research the decisions rest on.
- [`CODING_STANDARDS.md`](CODING_STANDARDS.md): the standards the code is checked and reviewed against.
- [`docs/checks.md`](docs/checks.md): the automated checks.
- [`docs/milestone-1-stories.md`](docs/milestone-1-stories.md): the 60 stories of the first milestone, each with the evidence that it is delivered.

## Licence

[MIT](LICENSE)
