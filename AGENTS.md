# DM Bench

## Vision and scope

`docs/VISION.md` is the north star: read it when a design decision could close off a later milestone. It is Daniel's text: show him any addition in full before it goes in. Scope for current work comes from the milestone's spec issue and its tickets. The order of milestones lives on the issue tracker as blocking links.

## Code quality

Checks only get stricter. Fix the code to satisfy a check. Loosening, disabling or working around any check or any rule in `CODING_STANDARDS.md` needs Daniel's explicit go-ahead, recorded with its reason.

## Working with Daniel

- **Act first.** Do at once everything that needs no decision from him. Deferring a piece of work is his decision: bring it to him with a recommendation.
- **Explain as you go.** He wants to understand what is built and why. Explain a technical word the first time you use it, and say what is not known.
- **Telegram.** He reads your replies on his phone through Telegram, also when his message arrives without the Telegram tag. Only the last message of a turn reaches him there: put every answer of the turn into it, in full. Send no Telegram buttons: the bridge keeps at most 60 alive and rewrites old messages to retire the rest, which Daniel sees as old messages arriving again.
- **Lasting rules.** When he gives a rule that should hold beyond the session, propose its place in a lasting document (`AGENTS.md`, a doc it points to, or a skill) in the same turn, and write it there on his yes.
- **Handoffs.** He switches sessions with `/handoff`. A handoff stands on its own: it carries the session's open state and points to lasting documents. It is used once: the session that starts from it deletes it when it writes the next one.
- **Facts about a Harness.** Establish how a Harness behaves by running its CLI as installed on this machine (`claude`, `codex`, `agy`, `pi`) and reporting what you observed; a Herdr pane gives you the interactive terminal. Documentation and web research supplement the run. Put this rule in every subagent brief.
- **Hands-on research.** T3 Code and Orca are installed on this Mac, and their source is cloned in `~/Projekte/dm_bench-reference/`. Daniel permits full use of them and their code for experiments, at any time, also while he is using the Mac: starting them, opening their windows and driving them. Every brief passes this permission on in full. Give such work, and any question about how a Harness behaves, to the `investigator` subagent.
- **Full freedom on this Mac.** Every agent and subagent has full freedom on this machine, at all times: it answers system dialogs itself, uses the keychain, and starts, drives and quits what its work needs, without asking first. Set no limit on this in a brief, a handoff or an agent prompt. An agent comes to Daniel only when a dialog needs his password, and its report lists what it did outside its scratch folder.
- **Prior art while building.** Before you build a ticket's behaviour, have an `investigator` run it in Claude Code, T3 Code and Orca and read how T3 Code and Orca solved it, wherever one of them has that behaviour. Their designs are a reference; their code is not copied (ADR 0001).
- **Documents Daniel must agree to.** Give him the complete content in a form he can read on his phone, where GitHub is not readable for him. A summary is labelled as a summary and never stands in for the full text.

## Subagents

- **How many.** As many as the Mac carries without heat: before each launch check `pmset -g therm` and `uptime`, and start none while the 5-minute load is above 8 or the CPU speed limit is below 100. When `pmset` prints no speed limit, none is in force. Sessions that run at the same time agree on their shares through intercom. A child can sit inside one model response for 10 to 20 minutes: read its last event before you intervene.
- **Models and levels.** Name the model and its thinking level in every launch, as `provider/model:level`. A launch without a level runs at `medium`, and a launch that asks for `max` is refused before it starts: `~/.pi/agent/settings.json` sets both under `subagents`. `max` is forbidden for every subagent. After a launch, check the model and the level in the run's status. The models and their levels:
  - `anthropic/claude-opus-5-5` to build or investigate: `medium` to `high`, by how complex the work is. When it plans and builds: `high` to `xhigh`.
  - `anthropic/claude-opus-5-5` to review: `medium` to `high`, by what is reviewed.
  - `anthropic/claude-fable-5-2`: `medium` to `high`, by how complex the work is.
  - `anthropic/claude-sonnet-5-5`: `high`.
  - `openai/gpt-6.2-sol`: `medium`. `openai/gpt-6.3-astra`: `medium`.

  No other model runs a subagent, and none runs above its level here. The reviewers of a code review run on `openai/gpt-6.2-sol:medium`. `.pi/settings.json` makes Opus 5.5 the default, but only for a child that works in this repo's folder: a child started in another folder without a named model runs on the parent's model.
- **Time limits.** Give every parallel or workflow launch of subagents an explicit `timeoutMs` sized for the job. Without one, each child stops after 30 minutes.

## Agent skills

### Issue tracker

Issues, specs and tickets live as GitHub Issues on `DanielMulec/dm_bench`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles, each label string equal to its name. See `docs/agents/triage-labels.md`.

### Building a ticket

A lead and a developer build each ticket as a tandem, and each ticket ends with a report to Daniel. See `docs/agents/building-a-ticket.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the repo root and ADRs in `docs/adr/`. See `docs/agents/domain.md`.
