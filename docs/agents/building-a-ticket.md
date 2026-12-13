# Building a ticket

A ticket is built by a tandem: a **lead** and a **developer**. The lead is the session Daniel talks to. The developer is the project agent `developer` (`.pi/agents/developer.md`), which pins its model.

## Who does what

- **The lead scaffolds.** It sets up the frame of the project: the workspace, the packages, the toolchain and the checks. Before a ticket's code is written, it writes the plan: the modules and their borders, the seams the tests act on, and the first test.
- **The developer writes the code**, test-first with the `tdd` skill.
- **They agree before code is written.** The developer reads the ticket and the plan and answers: it agrees, or it proposes something better and says why. The lead treats the developer's proposals the same way. The better argument wins, whoever made it.
- **When they cannot agree,** both views go to Daniel if the point touches the spec, a coding standard or a choice that is hard to reverse. On any other point the lead decides, and the report names the developer's view.
- **The developer has its work reviewed.** When the code is written, the developer runs the `code-review` skill. Both of its reviewers run on `openai/gpt-6.2-sol:medium`, every time. The developer fixes what they find, or says why it leaves a finding as it is.
- **The lead reads** the finished work and the review's findings, and reports to Daniel.

## Into `main`

- **A ticket is built on its own branch.**
- **The lead merges it** when every check is green and every finding of the review is settled: fixed, or left as it is with the reason in the report. The report to Daniel follows the merge.
- **Before the merge, Daniel decides** a disagreement the tandem brings to him, and every request that `AGENTS.md` or `CODING_STANDARDS.md` reserves for him.
- **Daniel starts each ticket's session.** The lead's work on a ticket ends with the report.

## The report at the end of a ticket

1. What is new, with a picture, and one thing to try in the Bench.
2. A fresh build in the Dock, once the Bench can be built.
3. Where there is nothing to click: the output of the checks, or a screenshot.
4. What changed where: every changed file with one line on what changed in it, grouped by package, and the commits, so that Daniel can open them in VS Code.
5. What the review found and what was done about it, and where lead and developer disagreed.
6. Which stories the ticket delivered. Each goes into the milestone's checklist in the repo, with its evidence.
