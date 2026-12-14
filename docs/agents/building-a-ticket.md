# Building a ticket

A ticket is built by a tandem: a **lead** and a **developer**. The lead is the session Daniel talks to. The developer is the project agent `developer` (`.pi/agents/developer.md`), which pins its model.

## Who does what

- **The lead scaffolds.** It sets up the frame of the project: the workspace, the packages, the toolchain and the checks. Before a ticket's code is written, it writes the plan: the modules and their borders, the seams the tests act on, and the first test.
- **The developer writes the code**, test-first with the `tdd` skill.
- **They agree before code is written.** The developer reads the ticket and the plan and answers: it agrees, or it proposes something better and says why. The lead treats the developer's proposals the same way. The better argument wins, whoever made it.
- **Tickets 2 and 3: two plans.** For these two tickets (issues 25 and 26) the lead and the developer each write the plan before either has seen the other's. The lead sends its plan only when the developer's has arrived. Then they agree on one. The report shows Daniel both plans and which parts of each went into the agreed one. After ticket 3 Daniel decides who writes the plan from then on, and his decision replaces this bullet.
- **When they cannot agree,** both views go to Daniel if the point touches the spec, a coding standard or a choice that is hard to reverse. On any other point the lead decides, and the report names the developer's view.
- **The developer has its work reviewed.** When the code is written, the developer runs the `code-review` skill. Both of its reviewers run on `openai/gpt-6.2-sol:medium`, every time. The developer fixes what they find, or says why it leaves a finding as it is.
- **Trial: Open Code Review reviews the ticket as well.** When the code is written, the developer also runs Alibaba's Open Code Review on the ticket's range, as `docs/agents/open-code-review.md` describes. It is independent of the `code-review` skill, and the report to Daniel shows its findings separately, with how many were real and how many were false alarms. Daniel ends the trial; that file says what to remove.
- **The lead reads** the finished work and the review's findings, and reports to Daniel.

## Requests to Daniel

- **One file for a ticket's requests.** The developer writes every request the ticket needs into one file, `/tmp/t<issue number>/requests-to-daniel.md`, numbered through. Each has the form of `CODING_STANDARDS.md`, "Asking for a loosening", and its recommendation. The developer goes on with the work that does not depend on the answers.
- **The lead checks the file and sends it to Daniel in full, in one message.** He answers "yes to all" or names numbers. Each answer goes into `docs/rule-decisions.md`, with his words and the date, before the setting changes. Before the merge, the lead checks each new line of the list at the end of that file against his answer: `pnpm check:decisions` sees that a switch-off is listed, not that he agreed to it.

## Into `main`

- **A ticket is built on its own branch.**
- **The lead merges it** when every check is green and every finding of the review is settled: fixed, or left as it is with the reason in the report. The report to Daniel follows the merge.
- **Before the merge, Daniel decides** a disagreement the tandem brings to him, and every request that `AGENTS.md` or `CODING_STANDARDS.md` reserves for him.
- **Daniel starts each ticket's session.** The lead's work on a ticket ends with the report.
- **GitHub refuses a commit on `main` that is not green.** `main` is protected: GitHub accepts a commit there only when both checks, `check` and `own-code`, are green for that same commit. This holds for everyone, also for the owner of the repository. It was tried on 13 December 2026, in ticket 1.

### How a commit reaches `main`

`pnpm land` does the three steps for the newest commit and deletes the branch afterwards. It stops at the first step that fails, so `main` gets nothing that is not green.

1. Push the commit to a branch. GitHub runs both checks on the newest commit of every push, on every branch.
2. Wait until both are green for it, about one minute: `gh run watch`, or `gh run list --branch <branch>`.
3. Push the same commit to `main`: `git push origin <branch>:main`.

- **A ticket.** When its branch is green and the review is settled, the lead pushes the branch's newest commit to `main`. When `main` has moved in the meantime, the lead first merges `main` into the branch, pushes the branch and waits for the checks.
- **A merge made locally is a new commit.** It has no checks yet, whatever the checks of its two parents were. It goes to a branch first, like every other commit.
- **A commit that changes only documents** goes the same way. When its branch differs from `main` in documents only, `own-code` ends in a few seconds, because there is no code to compare. On a branch that also changes code, `own-code` compares that code again.
- **A push straight to `main` is refused** with "Required status check ... is expected". Nothing is lost: push the commit to a branch and go on from step 2.

## The report at the end of a ticket

1. What is new, with a picture, and one thing to try in the Bench.
2. A fresh build in the Dock, once the Bench can be built.
3. Where there is nothing to click: the output of the checks, or a screenshot.
4. What changed where: every changed file with one line on what changed in it, grouped by package, and the commits, so that Daniel can open them in VS Code.
5. What the review found and what was done about it, and where lead and developer disagreed.
6. Which stories the ticket delivered. Each goes into the milestone's checklist in the repo, with its evidence.
