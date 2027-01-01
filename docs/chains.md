# Chains: a folder of briefs

Write your backlog as short briefs, start the chain, and review the branch later. Each task gets a fresh Claude Code
session, so one long conversation never builds up. `provider: agy` uses agy instead; see [Limits today](#limits-today).

```sh
handoff-chains init chains/night          # creates chain.yaml, _rules.md, _review.md and an example
handoff-chains check chains/night         # checks every brief before you leave
handoff-chains run chains/night --allow-agent [--until 08:00] [--worktree <path>] [--repo <path>] [--detach] [--json]
handoff-chains status chains/night [--json]
handoff-chains stop chains/night
```

The report is `chains/night/logs/REPORT.md`. Run the same command again to continue after a stop, a restart or a crash.

## A brief

`01-delivery-fee.md`. Headers come first and end at the first blank line.

```md
Commit: fix(cart): total includes the delivery fee
Allowed: ^(src/cart|test/cart)
Tests: test/cart/total.test.js

The cart total in src/cart/total.js leaves out the delivery fee. Add it, with tests.
```

- `Commit` (required): the commit message.
- `Allowed`: a pattern. A change to any other file is refused.
- `Model`: overrides the model for this brief.
- Test headers such as `Tests` are the ones you define in `chain.yaml`.

You can add briefs while the chain runs. A parked brief gets a new try after you edit it.

## What happens to each brief

1. A fresh session does the work.
2. The runner, not the agent, checks it: something changed, only allowed files, no deleted tests, your commands pass.
3. A second fresh session reviews the change without edit tools.
4. A failed check or review gets one repair. If the repair breaks the checks, the earlier good version is kept.
5. The runner commits it, or parks the work on a `parked/...` branch and goes on. Parked briefs get one more pass at the end.

## Context stays small

The runner reads the context size that Claude Code reports after every turn. When a session reaches `handoffAt` (130,000 tokens by
default) the runner waits for the current tool to finish, ends the session, and starts a fresh one with the same brief, the
work so far and the last notes. One more turn can go past the mark, so keep `handoffAt` well under the size you want to stay below.
After four full sessions on one try, the brief is parked as too large. The report shows the largest context of each task.

## Save the work to a remote

With `push: origin` in `chain.yaml`, the runner pushes after every task and when the run ends, so a dead computer costs you at
most the task in progress. `init` writes `push: origin` when the repository has that remote. Set `push: false` to keep everything local.

- It pushes the chain's branch and its `parked/...` branches, nothing else. It never forces a push.
- It refuses the remote's default branch, and an empty remote, where the first branch pushed would become the default.
- A failed push does not stop the chain. The report says so, and the next task tries again.
- Everyone who can read the remote can read the work. Parked work has not passed the checks or review. Earlier commits on the base branch
  that you have not pushed go along too, and a push can start your CI.
- It uses your normal Git login and runs your `pre-push` hook. It cannot answer a login prompt.

## Handoff notes

With the [handoff](https://github.com/rhishi99/handoff) skill installed, a task session that gets a context warning saves its
note to `.handoff/CURRENT.md` in the worktree and goes on. Chain sessions run with `HANDOFF_LAYOUT=default` and
`HANDOFF_DIR=.handoff`. If a session ends early and wrote a note, the next session on the same brief gets it (up to 6,000
bytes, marked as notes) in place of the last chat text. A note never carries over to another brief, and a link that leads
outside the worktree is ignored. Changes under `.handoff/` are never committed or checked against `Allowed`; files the
repository already tracks there are put back after each session.

## Usage limits

On a usage limit the chain waits until the reset time and continues; no brief is lost. If the reset is after `--until`, the run
ends and the brief stays in the queue. API keys are not passed to sessions, so they use your signed-in plan. If extra paid usage
starts, the session is ended and treated as a limit. Any other agent error is retried, then the chain pauses.

## Several chains at once

Use one folder per chain. Each has its own branch (`chain/<folder>`) and worktree, so they do not touch each other or your
checkout. They share your plan's usage limit, and they can still conflict when you merge them; give them separate parts of the code.

## chain.yaml

| Setting | Default | Meaning |
|---|---|---|
| `version` | `1` | Config format version (must be `1`) |
| `branch`, `base` | `chain/<folder>`, `HEAD` | Branch to commit to, and where it starts |
| `provider` | `claude` | `claude` or `agy` |
| `agent` | `['claude']` or `['agy']` | Executable list for the selected provider |
| `model`, `effort` | `sonnet`, `medium` | Passed to Claude Code; agy takes only `model`, with no default |
| `handoffAt` | `130000` | Context size that starts a fresh session (Claude Code only) |
| `stepMinutes`, `reviewMinutes` | `25`, `12` | Time limit of one session |
| `review` | `true` | Run the review session |
| `setup` | none | Commands for a new worktree, such as `[[npm, ci]]` |
| `tests` | none | Header name to `{run, cwd, match, minutes}` (`cwd` defaults to `.`, `minutes` to `10`) |
| `checks`, `final` | none | Commands after every task, and once at the end |
| `requireTests` | `false` | Refuse a change without a test |
| `testFiles` | common names | Pattern that says which files are tests |
| `push` | `false` | Remote to save the chain's branches to, such as `origin` |
| `env` | none | Names of extra environment variables to pass on |

Commands are lists and run without a shell. `_rules.md` and `_review.md` replace the built-in instructions.

## Safety

Sessions run with the agent's permission checks off, so nobody has to answer prompts. That is why `--allow-agent` is required.
The chain works in its own worktree, refuses `main` and `master`, and switches off `git push` and the GitHub
login for the processes it starts. Only the runner itself can push, and only if you set `push`. This guards against mistakes. It is not a sandbox: use it on code and briefs you trust.

## Limits today

Claude Code and agy only. Briefs run one at a time within a chain.

With `provider: agy` in `chain.yaml`, sessions run the Antigravity CLI:

- `model` is required (`agy models` lists them). A model name that contains `xhigh` is refused, and so are Claude
  Code's short names such as `sonnet`.
- agy reports no token counts. Context shows as unknown, `handoffAt` and `effort` are not used, so one try does not split across extra handoff sessions and only `stepMinutes`/`reviewMinutes` limit a session.
- A failed call that mentions a quota or account error (429, quota, credit, exhausted, eligibility, or any usage-limit or overload message) is treated as a
  usage limit with no known reset time: the chain tries again every 10 minutes. It never switches accounts.
- The reviewer keeps its edit tools. The runner undoes any file it changes.
- The full prompt is written to a file in the chain's `logs` folder, and agy is told to read it.
