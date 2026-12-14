# Milestone 1: the checklist of its 60 stories

The stories are those of the spec, issue 1 on GitHub ("Milestone 1 - Claude Code in DM Bench on the desktop"), with the numbers they have there. The spec is the source of their wording; this file copies it so that the evidence stands beside each story.

## How this file is kept

- A story is ticked when everything it asks for is built and shown. Until then its box stays open, also when a ticket has delivered a part of it.
- Each ticket adds the evidence for the stories it delivers, before it is merged: what was shown, where it can be seen again (a test, a command, a picture), and the date. This is point 6 of the report in `docs/agents/building-a-ticket.md`.
- "Tickets" names the tickets whose issue lists the story under "From the spec". A ticket's issue number is its number plus 23.
- When the spec changes a story, this file changes in the same commit.

## Projects

- [ ] **1.** As a user, I want to add an existing folder as a Project, so that I can work in code I already have.
  - Ticket: 11.
  - Evidence: none yet.

- [ ] **3.** As a user, I want a Project to work whether or not its folder is a git repository, so that I am not forced into git.
  - Ticket: 11.
  - Evidence: none yet.

- [ ] **4.** As a user, I want to see all my Projects in a sidebar, so that I can move between them quickly.
  - Ticket: 11.
  - Evidence: none yet.

- [ ] **5.** As a user, I want the Bench to ask once whether I trust a folder when I add it, and to ask before each new MCP server from the folder's list starts, so that a folder's hooks and MCP servers do not run without my say.
  - Tickets: 5, 11, 20.
  - Evidence: none yet.

- [ ] **7.** As a user, I want my Projects to still be there after I restart the Bench, so that I do not set them up again.
  - Ticket: 11.
  - Evidence: none yet.

## Sessions

- [ ] **8.** As a user, I want to start a new Session in a Project, so that I can give Claude Code a task there.
  - Tickets: 5, 21.
  - Evidence: none yet.

- [ ] **9.** As a user, I want to see a Project's Sessions under it in the sidebar, so that I can find earlier work.
  - Tickets: 12, 21.
  - Evidence: none yet.

- [ ] **10.** As a user, I want each Session to have a readable title, so that I can tell Sessions apart.
  - Ticket: 21.
  - Evidence: none yet.

- [ ] **12.** As a user, I want to reopen an earlier Session and see its whole conversation, so that I can pick up where I left off.
  - Tickets: 12, 22.
  - Evidence: none yet.

- [ ] **13.** As a user, I want to continue an earlier Session with a new prompt, so that Claude Code keeps its context.
  - Ticket: 23.
  - Evidence: none yet.

- [ ] **17.** As a user, I want the sidebar to show only Sessions I started in the Bench, so that it is not flooded with old terminal sessions.
  - Ticket: 21.
  - Evidence: none yet.

- [ ] **18.** As a user, I want a Session I started in the Bench to remain resumable from the Claude Code terminal by its session id, which the Bench shows me, so that the Bench never locks my work in.
  - Tickets: 12, 21, 22.
  - Evidence: none yet.

## The conversation

- [ ] **19.** As a user, I want Claude's answer to appear as it is written, so that I can read along.
  - Tickets: 4, 5.
  - Evidence: none yet.

- [ ] **20.** As a user, I want markdown in answers rendered properly, including code blocks with syntax colouring, so that answers are easy to read.
  - Ticket: 14.
  - Evidence: none yet.

- [ ] **21.** As a user, I want to see Claude's thinking the way my Claude Code terminal shows it: a line while Claude thinks, and summaries that I can expand or collapse when my Claude Code setting `showThinkingSummaries` is on, so that I can follow its reasoning without it drowning the answer.
  - Ticket: 25.
  - Evidence: none yet.

- [ ] **22.** As a user, I want every tool call shown with what it did and what came back, except Claude Code's own search for a tool, which my terminal hides too, so that nothing Claude Code does is hidden from me.
  - Ticket: 15.
  - Evidence: none yet.

- [ ] **23.** As a user, I want file edits shown as a diff, so that I can see exactly what changed.
  - Ticket: 16.
  - Evidence: none yet.

- [ ] **24.** As a user, I want shell commands shown with their command and output, so that I can check what ran.
  - Ticket: 15.
  - Evidence: none yet.

- [ ] **25.** As a user, I want tool calls from my MCP servers shown like any other tool call, so that my MCP workflows are visible in the Bench.
  - Tickets: 10, 15.
  - Evidence: none yet.

- [ ] **26.** As a user, I want long tool output collapsed by default and expandable, so that the conversation stays readable.
  - Ticket: 15.
  - Evidence: none yet.

- [ ] **27.** As a user, I want to see what subagents are doing inside a Session, so that delegated work is not a black box.
  - Ticket: 28.
  - Evidence: none yet.

- [ ] **29.** As a user, I want errors, retries and rate-limit notices from Claude Code shown plainly, so that I know why a run stalled.
  - Ticket: 27.
  - Evidence: none yet.

- [ ] **69.** As a user, I want a line while a turn runs that shows how long it has run, the tokens so far and the effort, so that I can see that Claude is working.
  - Ticket: 24.
  - Evidence: none yet.

- [ ] **70.** As a user, I want a line when a turn ends that shows how long it took and when it ended, so that I can tell a finished turn from a running one.
  - Ticket: 24.
  - Evidence: none yet.

- [ ] **71.** As a user, I want to see under a tool call why it ran without asking me, for example "Allowed by auto mode", so that I know which rule let it through.
  - Ticket: 26.
  - Evidence: none yet.

- [ ] **72.** As a user, I want to see after a turn when work that Claude started is still running, for example a shell command, so that I do not take the task for finished.
  - Ticket: 26.
  - Evidence: none yet.

- [ ] **73.** As a user, I want to see when Claude Code has summarised the conversation to free room, whether I asked for it with /compact or Claude Code did it by itself, so that I know why Claude no longer has the earlier detail.
  - Ticket: 26.
  - Evidence: none yet.

- [ ] **74.** As a user, I want to see a Session's folder, its Model and how full its context is, so that I know where it runs, which Model it uses and how much room is left.
  - Ticket: 29.
  - Evidence: none yet.

## Writing prompts

- [ ] **32.** As a user, I want a prompt box where I can write multi-line prompts, so that I can describe a task properly.
  - Tickets: 5, 31.
  - Evidence: none yet.

- [ ] **36.** As a user, I want to be told when a command only works in the Claude Code terminal, so that I am not left guessing why nothing happened.
  - Ticket: 31.
  - Evidence: none yet.

- [ ] **75.** As a user, I want a slash command that Claude Code does not know to be answered with "Unknown command" before it is sent, as in my terminal, so that a typing mistake does not cost a turn.
  - Ticket: 31.
  - Evidence: none yet.

## Permissions and questions

- [ ] **38.** As a user, I want Claude Code's permission prompts shown as a clear card with what it wants to do, so that I can decide with full information.
  - Ticket: 17.
  - Evidence: none yet.

- [ ] **39.** As a user, I want to allow or deny a request, so that I stay in control.
  - Ticket: 17.
  - Evidence: none yet.

- [ ] **42.** As a user, I want Claude's multiple-choice questions shown with the short label Claude gives each question and with choices I can pick, so that answering is one click.
  - Ticket: 18.
  - Evidence: none yet.

- [ ] **43.** As a user, I want a Session that is waiting for my answer to wait as long as I need, so that stepping away costs nothing.
  - Ticket: 17.
  - Evidence: none yet.

- [ ] **44.** As a user, I want to see the Session's current permission mode, named as my terminal names it, so that I know how much Claude Code may do unasked.
  - Ticket: 29.
  - Evidence: none yet.

- [ ] **46.** As a user, I want a new Session to start in the mode my Claude Code settings define, so that the Bench behaves like my terminal.
  - Ticket: 29.
  - Evidence: none yet.

- [ ] **76.** As a user, I want to refuse a request and stop the turn in one step, so that I can halt Claude at the moment it asks for something I do not want.
  - Ticket: 19.
  - Evidence: none yet.

- [ ] **77.** As a user, I want to answer one of Claude's questions in my own words instead of picking a choice, so that I am not limited to the answers Claude thought of.
  - Ticket: 18.
  - Evidence: none yet.

## Stopping, quitting and coming back

- [ ] **52.** As a user, I want to stop a running Session at any time, so that I can interrupt work that is going the wrong way.
  - Ticket: 19.
  - Evidence: none yet.

- [ ] **53.** As a user, I want a stopped Session to stay usable, so that I can redirect it with a new prompt.
  - Ticket: 19.
  - Evidence: none yet.

- [ ] **54.** As a user, I want a warning when I quit while Sessions are running, so that I do not kill work by accident.
  - Ticket: 30.
  - Evidence: none yet.

- [ ] **55.** As a user, I want my Sessions and their conversations to be there when I reopen the Bench, so that quitting loses nothing I have seen.
  - Ticket: 12.
  - Evidence: none yet.

- [ ] **56.** As a user, I want to resume a Session that was running when I quit, so that I can carry on.
  - Ticket: 23.
  - Evidence: none yet.

## My Claude Code setup and login

- [ ] **57.** As a user, I want the Bench to run the Claude Code my terminal runs and to show me its place and version, so that I run the version I chose.
  - Tickets: 7, 8.
  - Evidence: none yet.

- [ ] **58.** As a user, I want my CLAUDE.md files, skills, hooks, plugins and MCP servers to apply in the Bench as they do in the terminal, so that I do not configure anything twice.
  - Tickets: 4, 10.
  - Evidence: none yet.

- [ ] **59.** As a user, I want the Bench to use the login my Claude Code already has, so that I use the subscription or key I already pay for.
  - Ticket: 4.
  - Evidence: none yet.

- [ ] **60.** As a user, I want the Bench never to read, store or pass on my credentials, so that my account stays in Anthropic's own flow.
  - Tickets: 4, 7.
  - Evidence: none yet.

- [ ] **61.** As a user, I want to be told clearly when Claude Code is missing, too old or not signed in, so that I know how to fix it.
  - Ticket: 8.
  - Evidence: none yet.

- [ ] **62.** As a user, I want to be asked, as in my terminal and with "No" preselected, whether to use an API key that is set in the Bench's environment, so that I am not billed in a way I did not choose.
  - Ticket: 8.
  - Evidence: none yet.

- [ ] **78.** As a user, I want to see which plan or key pays for my Sessions, so that I notice billing I did not choose.
  - Ticket: 8.
  - Evidence: none yet.

## The app

- [ ] **63.** As a user, I want the Bench to feel like a real Mac app with its own window and menus, so that it sits naturally beside my other tools.
  - Ticket: 30.
  - Evidence: none yet.

- [ ] **64.** As a user, I want the Bench to have its own look, distinct from Claude Code's own apps, so that it is clearly its own product.
  - Ticket: 34.
  - Evidence: none yet.

- [ ] **65.** As a contributor, I want to clone the repository and run the Bench from source with a few documented commands, so that I can try it and help.
  - Tickets: 1, 6.
  - Evidence, ticket 1: on 13 December 2026 a fresh clone of the branch was set up and checked with the commands in the README (`pnpm install`, `pnpm check`): every check green. GitHub repeats exactly these steps on a fresh machine for the newest commit of every push (`.github/workflows/check.yml`, job `check`; first green run: https://github.com/DanielMulec/dm_bench/actions/runs/49120900879). Open: running the Bench from source, which comes with ticket 5 (the development start) and ticket 6 (the built app).

- [ ] **79.** As a user, I want my Mac to stay awake while Claude works, so that a long turn is not cut off by sleep.
  - Ticket: 32.
  - Evidence: none yet.

- [ ] **80.** As a user, I want the Bench to react to every click and key press without a wait I can notice, also when my Mac is in battery saver, so that it never feels slow.
  - Tickets: 9, 13, 35.
  - Evidence: none yet.

- [ ] **81.** As a user, I want to start the Bench from the Dock like any other Mac app, so that I never type a command to open it.
  - Tickets: 6, 7.
  - Evidence: none yet.

## Keeping the door open

- [ ] **66.** As Daniel, I want nothing in Milestone 1 to block the rest of the vision, so that later milestones add to this base instead of replacing it.
  - Tickets: 2, 3, 36.
  - Evidence, ticket 2: on 13 December 2026 the contract was built so that later steps add to it. Every message about a Session names it. A prompt is a list of content blocks, of which `text` is the first kind. The answer to a permission request is an object with the field `decision`. A Client is brought up to date in parts that stay at or below any size limit from 4,096 bytes up; a test generates Sessions and limits and checks every message (`packages/contract/test/parts.test.ts`). The contract imports nothing except Zod, and a border rule holds that (`pnpm check:borders`, rule `the-contract-uses-nothing-except-zod`). Open: the Host that speaks it (ticket 3) and the check at the end of the milestone (ticket 36).
  - Evidence, ticket 3: on 14 December 2026 the first Host was built so that later milestones add to it. It is a plain Node program of its own, outside Electron (`packages/host/test/host/program-process.test.ts`; border rule `host-imports-nothing-from-electron`). It runs many Sessions from the start, one Harness process each (`packages/host/test/host/turn.test.ts`, "one process per Session"). Claude Code comes in at one seam, `packages/host/src/harness/harness.ts`; until ticket 4 a stand-in stands there. Several Clients can follow one Session at once, and a Client that attaches at any moment ends with the same state as one that was there from the start (`packages/host/test/stress/stress.test.ts`: in both properties every Client still connected holds the observer's view, and the property without a stop attaches one more Client at the end; `packages/host/test/host/large-session.test.ts` for a Session far above the message limit). What the Host does in every state on every event is a table in the code, and the compiler refuses a missing cell (`packages/host/src/lifecycle/`, `check:types`; rendered as `docs/host-lifecycle.md`, held by `tools/lifecycle/lifecycle.test.ts`). The contract's message limit is a checked type, so that the contract's cutting cannot fail (`packages/contract/test/parts.test.ts`, "a checked limit"). Open: the check at the end of the milestone (ticket 36).

- [ ] **67.** As Daniel, I want the desktop window to be only one Client of the Host, so that the phone can become a second Client in a later milestone.
  - Tickets: 2, 3.
  - Evidence, ticket 2: on 13 December 2026 a Client that is not the window spoke the contract over a real WebSocket: the test Client, against a scripted peer that reads with the Host's own reader (`packages/host/test/test-client/`, run with `pnpm check:tests`). It sends requests and gets the one response with each id, attaches to a Session at any time, and ends with the same view as a Client that was there from the start (`sessions.test.ts`). An invalid message is refused on each side. Open: a Host on the other end, which comes with ticket 3.
  - Evidence, ticket 3: on 14 December 2026 the Host stood on the other end, as a program of its own with one WebSocket on `127.0.0.1` that any Client with the launch's token can use; in the tests, with the stand-in in the place of Claude Code, the test Client, not a window, did everything a window will do: add a Project, start a Session, attach, prompt, see the answer as it comes, answer a permission request, stop the turn, and see the Host stop (`packages/host/test/host/`). A connection without the launch's token, or from a page of an Origin that is not allowed, is refused (`protections.test.ts`); the token is new at every start. Many Clients at once, connecting, leaving and attaching in any order, end with the same view of each Session as a Client that was there from the start (`packages/host/test/stress/stress.test.ts`). The program writes its address as one JSON line, so that whatever starts it can connect (`program.test.ts`, `program-process.test.ts`). Open: the window as a Client and how it gets the token (ticket 5); the phone is a later milestone.

- [ ] **68.** As Daniel, I want what is specific to Claude Code separated from what holds for every Harness, each part with one job and a clear border, so that adding a second Harness later starts from a few known places instead of a search through the whole Bench.
  - Ticket: 4.
  - Evidence: none yet.
