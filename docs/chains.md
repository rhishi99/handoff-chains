# Chains: a folder of briefs

Write your backlog as short briefs, start the chain, and review the branch later. Each task gets a fresh Claude Code
session, so one long conversation never builds up. `provider` picks another agent instead; see [Agents](#agents).

```sh
handoff-chains init chains/night          # creates chain.yaml, _rules.md, _review.md and an example
handoff-chains check chains/night [--repo <path>]  # checks every brief before you leave
handoff-chains run chains/night --allow-agent [--until 08:00] [--worktree <path>] [--repo <path>] [--detach] [--json]
handoff-chains status chains/night [--json]
handoff-chains stop chains/night
```

The report is `chains/night/logs/REPORT.md`. Run the same command again to continue after a stop, a restart or a crash (remove `chains/night/STOP` first if you ran `stop`).

See [examples/chain/README.md](../examples/chain/README.md) for a small chain folder you can copy.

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
- `Route`: the kind of work, which picks the model and effort. Default `code`. See [Routes](#routes).
- `Review`: `yes` or `no`. Without it, every brief is reviewed except those with `Route: light`.
- `Model`: overrides the route's model for this brief.
- Test headers such as `Tests` are the ones you define in `chain.yaml`.

You can add briefs while the chain runs. A parked brief gets a new try after you edit it.

## What happens to each brief

1. A fresh session does the work.
2. The runner, not the agent, checks it: something changed, only allowed files, no deleted tests, a test added or changed (not needed with `Route: light`), the tests named in the brief pass.
3. A second fresh session reviews the change without edit tools, unless the brief has `Review: no` or `Route: light`.
4. Your `checks` run on the version about to be committed, and never twice on the same version.
5. A failed check or review gets one repair. If the repair breaks something, the runner goes back to the version before it, and uses that only if it passes your `checks`.
6. The runner commits it, or parks the work on a `parked/...` branch and goes on. Parked briefs get one more pass at the end.

## Routes

| Route | Model and effort |
|---|---|
| `code` | The chain's `model` and `effort` (Sonnet, medium) |
| `ui` | The chain's `model`, high effort |
| `light` | Haiku, low effort |
| `review` | The chain's `model` and `effort`; used for reviews, not for briefs |

Change a route or add your own. What you leave out comes from the built-in route, then from the chain.

```yaml
routes:
  review: {model: opus}
  docs: {model: haiku, effort: medium}
```

Each work session also gets a `helper` agent on Haiku that reads long files, runs tests and returns a short summary, so that
output stays out of the main session. Set another model with `helper`, or `false` to turn it off. The helper works with Claude Code
only. With any other provider, every route uses the chain's `model` until you set one, and the efforts in the table above do not apply.

## Speed

- Name the tests that matter in each brief. They run after every try.
- Put slow suites in `final`. They then run once, after the last task. A failure there is reported, not repaired.
- Use `checks` for short commands that every commit must pass.
- A review costs one more session per task. Put `Review: no` in briefs where a mistake is cheap, or `review: false` in `chain.yaml`.
- Put work that touches separate parts of the code in separate chains and run them side by side.

## Context stays small

Sessions start light: personal settings, personal plugins and skills, and unused tools are left out, because all of it is read again on
every turn. The project's own settings and instructions still load. Measured on one computer, a session started at 11,500 tokens
instead of 21,700. Set `startup: full` if your tasks need your personal setup, web access or skills.


The runner reads the context size that Claude Code or OpenCode reports during a session. The other agents report none (see [Agents](#agents)). When a session reaches `handoffAt` (130,000 tokens by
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

With `startup: full` and the [handoff](https://github.com/rhishi99/handoff) skill installed, a task session that gets a context warning saves its
note to `.handoff/CURRENT.md` in the worktree and goes on. Chain sessions run with `HANDOFF_LAYOUT=default` and
`HANDOFF_DIR=.handoff`. If a session ends early and wrote a note, the next session on the same brief gets it (up to 6,000
bytes, marked as notes) in place of the last chat text. A note never carries over to another brief, and a link that leads
outside the worktree is ignored. Changes under `.handoff/` are never committed or checked against `Allowed`; files the
repository already tracks there are put back after each session.

## Usage limits

On a usage limit the chain waits until the reset time and continues; no brief is lost. If the reset is after `--until`, the run
ends and the brief stays in the queue. API keys are not passed to sessions, so they use your signed-in plan. If extra paid usage
starts, the session is ended and treated as a limit. Any other agent error is retried, then the chain pauses.

## Spending cap

With `spendCap: 10` in `chain.yaml`, the chain pauses when its sessions have cost 10 US dollars. It is off by default.

- The amount is counted at API list prices, as Claude Code reports it. On a Claude plan it is not a bill; it only measures how much the chain used.
- Each session may use only what is left. Claude Code checks this between turns, so the total can end slightly above the cap.
- Spending is remembered between runs. To continue after a pause, raise `spendCap` and run the chain again. The unfinished brief stays in the queue and its work is kept.
- A session that was ended early reports no cost. The runner then estimates it, on the high side. The report says when part of the total is an estimate.
- The report shows the cost of each task, with or without a cap.
- `spendCap` works with Claude Code only. The other agents report no cost, so it is refused with them.

## Several chains at once

Use one folder per chain. Each has its own branch (`chain/<folder>`) and worktree, so they do not touch each other or your
checkout. They share your plan's usage limit, and they can still conflict when you merge them; give them separate parts of the code.

## chain.yaml

| Setting | Default | Meaning |
|---|---|---|
| `version` | `1` | Config format version (must be `1`) |
| `branch`, `base` | `chain/<folder>`, `HEAD` | Branch to commit to, and where it starts |
| `provider` | `claude` | `claude`, `codex`, `opencode`, `copilot`, `gemini` or `agy`; see [Agents](#agents) |
| `agent` | the provider's name, such as `['claude']` | Executable list for the selected provider |
| `model`, `effort` | `sonnet`, `medium` | Defaults for Claude Code. Other agents differ; see [Agents](#agents) |
| `routes` | see [Routes](#routes) | Model and effort for each kind of work |
| `helper` | `haiku` | Model of the helper agent, or `false` (Claude Code only) |
| `startup` | `light` | `light` or `full`; see [Context stays small](#context-stays-small) (Claude Code only) |
| `handoffAt` | `130000` | Context size that starts a fresh session (Claude Code and OpenCode only) |
| `stepMinutes`, `reviewMinutes` | `25`, `12` | Time limit of one session |
| `review` | `true` | Review every brief except those with `Route: light`. `Review:` in a brief overrides it |
| `setup` | none | Commands for a new worktree, such as `[[npm, ci]]` |
| `tests` | none | Header name to `{run, cwd, match, minutes}` (`cwd` defaults to `.`, `minutes` to `10`) |
| `checks`, `final` | none | Commands before each commit, and once at the end |
| `requireTests` | `true` | Refuse a change that adds or changes no test, except with `Route: light` |
| `testFiles` | common names | Pattern that says which files are tests |
| `spendCap` | `false` | US dollars at which the chain pauses; see [Spending cap](#spending-cap) (Claude Code only) |
| `push` | `false` | Remote to save the chain's branches to, such as `origin` |
| `env` | none | Names of extra environment variables to pass on |

Commands are lists and run without a shell. `_rules.md` and `_review.md` replace the built-in instructions.

## Safety

Sessions run with the agent's permission checks off, so nobody has to answer prompts. That is why `--allow-agent` is required.
The chain works in its own worktree, refuses `main` and `master`, and switches off `git push` and the GitHub
login for the processes it starts. Only the runner itself can push, and only if you set `push`. This guards against mistakes. It is not a sandbox: use it on code and briefs you trust.

## Agents

Set `provider` in `chain.yaml`. One chain uses one agent.

| `provider` | Model rule | Context size known | Effort used | What is different |
|---|---|---|---|---|
| `claude` (Claude Code) | Default `sonnet` | Yes | Yes, default `medium` | The only one with `helper`, `spendCap` and `startup` |
| `codex` (Codex CLI) | `model` required | No | Yes, default `medium` | Runs with approvals and sandbox off |
| `opencode` (OpenCode, experimental) | `model` required, as `provider/model` (`opencode models`) | Yes | Only if you set it; passed as the model variant | Runs with `--pure` |
| `copilot` (GitHub Copilot CLI) | Default `auto` | No | Only if you set it | Runs without its built-in GitHub server. The reviewer runs without its edit tools. Reports no token counts |
| `gemini` (Gemini CLI, experimental) | `model` required | No | No | Tested only against a stand-in, not a live session. Run `gemini` once to sign in |
| `agy` (Antigravity CLI) | `model` required (`agy models`), no `xhigh` names | No | No | Reports no token counts. Gets the prompt as a file in the chain's `logs` folder |

For every agent except Claude Code:

- Claude Code's short names, such as `sonnet`, are refused as model names.
- `helper` and `spendCap` are refused: they work with Claude Code only.
- Without a known context size, `handoffAt` is not used; `stepMinutes` and `reviewMinutes` limit a session.
- A usage limit has no known reset time, so the chain tries again every 10 minutes. It never switches accounts.
- The reviewer keeps its edit tools, except with Copilot. The runner undoes any change it makes in the worktree.

Environment variables such as API keys are passed to a session only if you list their names under `env`. OpenCode needs this when
it signs in with environment variables. Copilot uses its stored login, and gets `GH_TOKEN` only if you list it.

## Limits today

Claude Code, Codex, OpenCode, Copilot, Gemini CLI and agy. Cursor is not supported. Briefs run one at a time within a chain.
