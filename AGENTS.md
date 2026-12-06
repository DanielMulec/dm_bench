# DM Bench

## Vision and scope

`docs/VISION.md` is the north star: read it when a design decision could close off a later milestone. Scope for current work comes from the milestone's spec issue and its tickets.

## Code quality

Checks only get stricter. Fix the code to satisfy a check. Loosening, disabling or working around any check or any rule in `CODING_STANDARDS.md` needs Daniel's explicit go-ahead, recorded with its reason.

## Working with Daniel

- **Subagent models.** Run subagents on `anthropic/claude-opus-5-5` or `anthropic/claude-sonnet-5-5`, with Sonnet at `high` thinking or above.
- **Time limits.** Give every parallel or workflow launch of subagents an explicit `timeoutMs` sized for the job. Without one, each child stops after 30 minutes.
- **Facts about a Harness.** Establish how a Harness behaves by running its CLI as installed on this machine (`claude`, `codex`, `agy`, `pi`) and reporting what you observed; a Herdr pane gives you the interactive terminal. Documentation and web research supplement the run. Put this rule in every subagent brief.
- **Documents Daniel must agree to.** Give him the complete content in a form he can read on his phone, where GitHub is not readable for him. A summary is labelled as a summary and never stands in for the full text.

## Agent skills

### Issue tracker

Issues, specs and tickets live as GitHub Issues on `DanielMulec/dm_bench`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles, each label string equal to its name. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the repo root and ADRs in `docs/adr/`. See `docs/agents/domain.md`.
