# Open Code Review (trial)

A trial that Daniel started on 14 December 2026 and ends when he says so. [Open Code Review](https://github.com/alibaba/open-code-review) is Alibaba's command-line review tool, `ocr`. It reviews a ticket in addition to the `code-review` skill and independently of it: its own pipeline, its own rules, its own findings.

## What it does here

`ocr` reads the diff of a range and asks a model about each group of changed files, with the rules of `.opencodereview/rule.json` as its checklist. The model can open any file of the repo while it reviews. The model is `gpt-6.2-sol` at medium effort on Daniel's ChatGPT plan, the same model as the two reviewers of the `code-review` skill. A review of a ticket takes about three minutes and costs no money.

## Running it

In the ticket's folder, with the ticket's work committed. `out` is the ticket's folder in `/tmp`, here for issue 26, and `base` is the commit the developer started from, the same one the two reviewers of the `code-review` skill get:

```bash
out=/tmp/t26
base=<commit>
mkdir -p "$out"
OCR_NO_UPDATE=1 ocr review --from "$base" --format json --audience agent \
  --output "$out/ocr-review.json"
```

So both reviews see the same changes. `OCR_NO_UPDATE=1` keeps the tool from installing a newer version of itself in the background. Set it on every call of `ocr`, also on `ocr --version` and `ocr config`: on 14 December 2026 one `ocr --version` without it replaced 1.14.12 with 1.14.13, eleven seconds before a review started, so that review's version is not certain. 1.14.13 has stayed since.

To read the findings, one per block with file, lines, kind and weight:

```bash
jq -r '.comments[] | "\(.path):\(.start_line)-\(.end_line) [\(.category)/\(.severity)]\n\(.content)\n"' \
  "$out/ocr-review.json"
```

## What to do with the findings

The developer reads every finding against the code. On ticket 2 about half of the findings were worth acting on, about one in eight was a false alarm, and the rest were theoretical or style; every line number was right. The developer fixes a real finding, or says why it leaves it as it is. The report to Daniel shows these findings apart from those of the two reviewers: how many there were, how many were real, how many were false alarms, and which real ones the two reviewers did not have.

## What is set up, and where

- **In the repo:** `.opencodereview/rule.json`. It adds test files and `docs/` to what is reviewed, which the tool skips by default, and gives the tool the Limits and the "Judged in review" section of `CODING_STANDARDS.md` as rules. That text is a copy of 14 December 2026: it does not follow later changes of `CODING_STANDARDS.md`.
- **On this Mac:** the program (`@alibaba-group/open-code-review`, version 1.14.13), and `~/.opencodereview/` with the configuration, the sign-in to Daniel's ChatGPT account and a record of every review, which contains the reviewed code.

Setting it up on another machine:

```bash
npm i -g @alibaba-group/open-code-review@1.14.13
ocr auth login        # a browser window: sign in with the ChatGPT account
ocr config set provider chatgpt
ocr config set providers.chatgpt.model gpt-6.2-sol
ocr config set providers.chatgpt.extra_body '{"reasoning":{"effort":"medium"}}'
ocr llm test
```

## Removing it

1. In the repo, in one commit: delete `.opencodereview/` and this file, and delete the bullet "Trial: Open Code Review reviews the ticket as well" in `docs/agents/building-a-ticket.md`.
2. On the Mac: `ocr auth logout`, then `rm -rf ~/.opencodereview` and `npm rm -g @alibaba-group/open-code-review`.
