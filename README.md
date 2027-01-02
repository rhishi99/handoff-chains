# Handoff Chains

**Chained execution of your tasks in AI agents.**

Write one short file per coding task and run one command. Each task gets a new Claude Code session, one after another. Work that passes your tests is committed to a separate branch. Work that fails is set aside for you.

Website: [rhishi99.github.io/handoff-chains](https://rhishi99.github.io/handoff-chains/) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Models and routes](#which-model-does-what) · [Comparison](#how-it-compares) · [Safety](#safety) · [Troubleshooting](#troubleshooting)

![Task files go one at a time through a new Claude Code session, your tests and a review. Passing work lands on one branch, failing work is set aside.](assets/how-it-works.svg)

## Why a new session for each task

One Claude Code session has limited memory, and every task fills it up. In a long session that works through a whole list, early details get lost, old mistakes stay in view, and each step rereads a bigger context.

Handoff Chains starts every task in a fresh session that sees only that task, the project's own files, and the rules. Nothing is left over from the task before, so the tenth task gets the same clean start as the first. If one session still grows past `handoffAt` (130,000 tokens by default), a fresh session continues the same task.

## Quick start

### 1. Check what you need

- **Windows, macOS and Linux** are supported.
- **Node.js 22.13 or newer** and **Git**.
- **Claude Code, signed in** with your Claude plan (`claude` then `/login`). API keys are not passed to sessions unless you list them under `env` in `chain.yaml`. Codex, OpenCode, GitHub Copilot, Gemini CLI or Antigravity (`agy`) can run tasks instead; see [Using another agent](#using-another-agent).

### 2. Install

```sh
npm install -g handoff-chains
```

To run it from the source instead:

```sh
git clone https://github.com/rhishi99/handoff-chains
cd handoff-chains
npm ci --ignore-scripts
npm test
npm link
```

Without a global link, run `node <checkout>/bin/handoff-chains.js` from your repository.

### 3. Create a chain folder in your own Git repository

Run this inside the Git repository you want to change, not inside the Handoff Chains checkout. `chains/night` must be inside that repository.

```sh
cd your-project
handoff-chains init chains/night
```

This creates `chain.yaml`, `_rules.md`, `_review.md`, and `01-example.md.txt`.

### 4. Write one brief per task, and turn on `Tests:`

A **brief** is one Markdown file for one task. Its headers end at the first blank line. Add numbered `.md` files such as `01-delivery-fee.md`:

```md
Commit: fix(cart): total includes the delivery fee
Allowed: ^(src/cart|test/cart)
Route: code
Tests: test/cart/total.test.js

The cart total in src/cart/total.js leaves out the delivery fee. Add it, with tests.
```

- `Commit:` is the commit message for this task.
- `Allowed:` is a regular expression for the files this task may change. A change outside it fails the check.
- `Route:` picks the model and effort (see [Which model does what](#which-model-does-what)).
- `Tests:` names the test files that must pass.

The `Tests:` header only works after you map it to your test command. In the generated `chains/night/chain.yaml`, uncomment these two lines before you use `Tests:`:

```yaml
tests:
  Tests: {run: [node, --test], cwd: ., match: '\.test\.js$'}
```

Change `run` if your project uses another test runner. If you leave `Tests:` out of the brief, you can skip this step.

If your project needs installed dependencies, add a `setup` line to `chain.yaml`. It runs once in the new worktree, for example `setup: [[npm, ci]]`.

### 5. Choose whether branches are pushed

`init` sets `push: origin` in `chain.yaml` when your repository has an `origin` remote, and `push: false` when it does not. With `push: origin`, the runner pushes the chain's own branch and its `parked/...` branches to `origin` after every task. It never pushes your default branch and never force-pushes.

To keep every branch on your computer, set this in `chains/night/chain.yaml` before you run:

```yaml
push: false
```

### 6. Check every brief

```sh
handoff-chains check chains/night
```

With the brief and `chain.yaml` above, the check prints:

```text
ok   01-delivery-fee  fix(cart): total includes the delivery fee
```

If you see `unknown header Tests`, the `tests:` lines in `chain.yaml` are still commented out (step 4).

### 7. Run the chain in the foreground

```sh
handoff-chains run chains/night --allow-agent
```

`--allow-agent` confirms that you accept sessions running with the agent's permission prompts off. The command stays in your terminal until the chain finishes. See [Run options](#run-options) to stop by a time or run in the background.

Watch progress with `handoff-chains status chains/night`, or stop early with `handoff-chains stop chains/night`. Run the same `run` command again to continue after a stop, restart or crash (remove `chains/night/STOP` first if you ran `stop`).

### 8. Review and merge the branch

Passing commits land on `chain/night` (or the `branch` set in `chain.yaml`). Failing work is saved on `parked/...` branches. Read `chains/night/logs/REPORT.md` for every result.

```sh
git log --oneline main..chain/night
git diff main..chain/night
git switch main
git merge --no-ff chain/night
```

Nothing is merged for you. You decide what to merge.

## Run options

| Option | What it does |
| --- | --- |
| `--allow-agent` | Required. Confirms that sessions may run with permission prompts off. |
| `--until 08:00` | Starts no new task after this time. Tasks that are left stay in the folder for the next run. |
| `--detach` | Runs the chain in the background and returns to your terminal. |
| `--worktree <path>` | Chooses the folder of the chain's worktree. |
| `--repo <path>` | Names the repository when you run from another folder. |

For an overnight run: `handoff-chains run chains/night --allow-agent --until 08:00 --detach`.

## Words used here

- **Brief**: one Markdown file that describes one task.
- **Chain**: a folder of briefs, such as `chains/night`, with its `chain.yaml`.
- **Route**: the model and effort for a task, chosen with `Route:` in the brief.
- **Worktree**: a second copy of your repository in another folder, where the chain works without touching your checkout.
- **Parked**: a task that still failed after its retries. Its work is saved on a `parked/...` branch for you.
- **`Allowed:`**: a regular expression for the files a task may change.

## How it works

1. A fresh session does the work in the chain's own Git worktree and branch.
2. The runner checks the change: something changed, only `Allowed` files were touched, a test was added or changed, no tests were deleted, and the tests named in the brief pass.
3. A second fresh session reviews the diff without edit tools.
   Review and the new-test rule are on by default and skipped for `Route: light`. Turn them off with `Review: no` in a brief, or `review: false` and `requireTests: false` in `chain.yaml`.
4. Your `checks` run once, just before the commit. Commands in `final` run once, after the last task.
5. A failed check or review gets one repair try. If the repair breaks something, the version before it is used if it passes.
6. Passing work is committed. Failing work is saved on a `parked/...` branch and gets one more pass at the end.

## Which model does what

Claude Code offers several Claude models. Opus is the largest, Sonnet is the everyday coding model, and Haiku is the smallest and fastest. Handoff Chains uses them like this:

| Work | Model | How to choose it |
| --- | --- | --- |
| Decide and sort the backlog, write the briefs | You, or Opus in a normal session | The included skill tells Claude how |
| Code | Sonnet | Default, or `Route: code` |
| UI and UX | Sonnet, high effort | `Route: ui` |
| Small edits | Haiku | `Route: light` |
| Read long files, run tests, summarize | Haiku helper | Each session can call it when needed |
| Review | Sonnet | On by default; `Review: no` or `Route: light` skips it |

Change any of these under `routes` and `helper` in `chain.yaml`. Nothing switches model by itself.

## How it compares

| Feature | Handoff Chains | One long Claude Code session |
| --- | --- | --- |
| Memory | A new session for each task | All tasks share one memory; early details get lost |
| Tests | Run by the tool, not taken from what the AI says | Depends on the session |
| Review | A second fresh session, on by default | None unless you ask |
| Failed task | One repair, a second try at the end, work kept on its own branch | Stays in the same session |
| Your branch | Work goes to a separate branch; you merge | Changes land where you work |

The [website](https://rhishi99.github.io/handoff-chains/#when) compares Handoff Chains with four similar projects.

## Limits and saving

Sessions start without your personal Claude Code settings, plugins and unused tools, because those are read again on every turn.
On one computer this cut the start from 21,700 to 11,500 tokens. Settings in the project itself still load.

If a session reaches `handoffAt` (130,000 tokens by default), it stops after the current tool and a fresh session continues the same brief.
On a usage limit, the chain waits until the reset time and continues (or stops if reset is after `--until`).
With `spendCap: 10` in `chain.yaml`, the chain pauses when its sessions have cost 10 US dollars at API list prices. On a Claude plan that amount is not a bill.
With `push: origin` in `chain.yaml`, the runner saves the chain's branch and `parked/...` branches after every task. `init` sets `push: origin` when that remote exists, or `push: false` otherwise.

See [docs/chains.md](docs/chains.md) for all settings, handoff notes, and running several chains at once.

## When to use it and when not

- **Use it** for a backlog of clear, bounded coding tasks that automated tests can verify, in a repository you trust.
- **Skip it** for open-ended design work that needs back-and-forth, untrusted code or prompts, or tasks with no tests. For one quick edit, ask Claude Code directly.

Briefs in one chain run one at a time. To work on separate parts of a repository in parallel, use one folder per chain.

## Safety

Sessions run with the agent's permission checks off (`--dangerously-skip-permissions`) so nobody has to answer prompts.
That is why `--allow-agent` is required. This tool is not a sandbox: the file check looks at your project after each task, but it does not stop Claude Code from reaching other files or running commands on your computer. Use it only on code and briefs you trust.

Each chain works in its own worktree, refuses `main` and `master`, does not pass API keys unless listed in `env`, and blocks `git push` and the GitHub login for processes it starts.
Only the runner itself pushes, and only when `push` is set in `chain.yaml`. It never forces a push, and it refuses the remote's default branch and empty remotes.

## Using another agent

Set `provider` in `chain.yaml` to `codex`, `opencode`, `copilot`, `gemini` or `agy`. Most also need a `model`. OpenCode and Gemini CLI are experimental.
They differ in what they report and accept; see the [table of agents](docs/chains.md#agents).

## Works with Handoff

[Handoff](https://github.com/rhishi99/handoff) is our separate tool that saves notes between AI coding sessions. It is optional: Handoff Chains does not need it and never installs it.
To use both with Claude Code, install the Handoff skill and set `startup: full` in `chain.yaml`. If a session ends early and left a note, the next session on the same brief continues from it.
`startup: full` also loads your personal settings and plugins, so each session starts with more tokens. See [handoff notes](docs/chains.md#handoff-notes).

## Troubleshooting

| Problem | What to do |
| --- | --- |
| `handoff-chains: command not found` | Run `npm install -g handoff-chains` again, or use the source install in step 2. Check `node --version` is 22.13 or newer. |
| `unknown header Tests` | Uncomment `tests:` and the `Tests:` line in `chain.yaml` (step 4), or remove `Tests:` from the brief. |
| `check` or `run` cannot find the repository | Run from inside your Git repository, or pass `--repo <path>`. `chains/night` must be inside that repository. |
| Tests fail because modules are missing | The worktree is a fresh copy without `node_modules`. Add `setup: [[npm, ci]]` to `chain.yaml`. |
| Claude Code is not signed in, or asks for an API key | Sign in with your Claude plan (`claude`, then `/login`). API keys are withheld by default. |
| Branches appeared on `origin` | `init` sets `push: origin` when that remote exists. Set `push: false` to keep branches local. |
| The chain stopped | Read `chains/night/logs/REPORT.md` and `handoff-chains status chains/night`. Remove `chains/night/STOP` if you ran `stop`, then run the same `run` command again. |

## Learn more

- [Included skill](skills/handoff-chains/SKILL.md): lets Claude Code write the briefs for you.
- [Plugins](docs/PLUGINS.md): install the skill for Claude Code, Codex and OpenCode.
- [Example chain](examples/chain/): a ready folder with `push: false` and a `Tests` command.
- [All chain settings](docs/chains.md).

## The older YAML workflow engine

The earlier declarative DAG engine (parallel steps, nested chains, approvals and OpenCode/mock adapters) is documented in [docs/workflows.md](docs/workflows.md) and [docs/architecture.md](docs/architecture.md).

## License

MIT. Independently authored. See [LICENSE](LICENSE).
