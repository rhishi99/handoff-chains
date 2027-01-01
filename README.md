# Handoff Chains

**Chained execution of your tasks in AI agents.**

Sort your backlog yourself or with Opus, and write one short file per task. Each task goes to the model you chose for that
kind of work: Sonnet for code and UI, Haiku for small jobs, test runs and long files. Tasks run one after another, or as several
chains side by side. Work that passes your checks becomes commits on a separate branch. What fails is set aside for you.

![Task files go one at a time through a new Claude Code session, your tests and a review. Passing work lands on one branch, failing work is set aside.](assets/how-it-works.svg)

## Use it in three steps

1. **Create a folder and write one brief per task.**

   ```sh
   handoff-chains init chains/night
   ```

   This creates `chain.yaml`, `_rules.md`, `_review.md`, and `01-example.md.txt`.
   Add numbered `.md` files like `01-delivery-fee.md`:

   ```md
   Commit: fix(cart): total includes the delivery fee
   Allowed: ^(src/cart|test/cart)
   Route: code
   Tests: test/cart/total.test.js

   The cart total in src/cart/total.js leaves out the delivery fee. Add it, with tests.
   ```

   Headers end at the first blank line. To use `Tests:`, uncomment `tests:` and the `Tests:` line in the generated `chain.yaml`.
   Check every brief before you leave with `handoff-chains check chains/night`.

2. **Run the chain.**

   ```sh
   handoff-chains run chains/night --allow-agent --until 08:00 --detach
   ```

   Watch progress with `handoff-chains status chains/night` or stop early with `handoff-chains stop chains/night`.
   Run the same `run` command again to continue after a stop, restart or crash (remove `chains/night/STOP` first if you ran `stop`).

3. **Review the branch.**

   Passing commits land on `chain/night` (or the `branch` set in `chain.yaml`).
   Failing work is saved on `parked/...` branches. Read `chains/night/logs/REPORT.md` for every result.

## Install

It needs Node.js 22.13+, Git, and Claude Code (or `agy`).

```sh
npm install -g handoff-chains
```

To run it from a clone of this repository instead:

```sh
npm ci --ignore-scripts
npm test
npm link
```

Without a global link, run `node <checkout>/bin/handoff-chains.js` from your repository. From this checkout, pass `<path>/chains/night` to `npm run start --` (`--repo <path>` is only for `check` and `run`).

## What happens to each task

1. A fresh session does the work in the chain's own Git worktree and branch.
2. The runner checks the change: something changed, only `Allowed` files were touched, a test was added or changed, no tests were deleted, and the tests named in the brief pass.
3. A second fresh session reviews the diff without edit tools.
   Review and the new-test rule are on by default and skipped for `Route: light`. Turn them off with `Review: no` in a brief, or `review: false` and `requireTests: false` in `chain.yaml`.
4. Your `checks` run once, just before the commit. Commands in `final` run once, after the last task.
5. A failed check or review gets one repair try. If the repair breaks something, the version before it is used if it passes.
6. Passing work is committed. Failing work is saved on a `parked/...` branch and gets one more pass at the end.

## Which model does what

| Work | Model | How to choose it |
|---|---|---|
| Decide and sort the backlog, write the briefs | You, or Opus in a normal session | The included skill tells Claude how |
| Code | Sonnet | Default, or `Route: code` |
| UI and UX | Sonnet, high effort | `Route: ui` |
| Small edits | Haiku | `Route: light` |
| Read long files, run tests, summarize | Haiku helper | Each session can call it when needed |
| Review | Sonnet | On by default; `Review: no` or `Route: light` skips it |

Change any of these under `routes` and `helper` in `chain.yaml`. Nothing switches model by itself.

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
- **Skip it** for open-ended design work that needs back-and-forth, untrusted code or prompts, or tasks with no tests.

Briefs in one chain run one at a time. To work on separate parts of a repository in parallel, use one folder per chain.

## Safety

Sessions run with the agent's permission checks off (`--dangerously-skip-permissions`) so nobody has to answer prompts.
That is why `--allow-agent` is required. This tool is not a sandbox: use it only on code and briefs you trust.

Each chain works in its own worktree, refuses `main` and `master`, does not pass API keys unless listed in `env`, and blocks `git push` and the GitHub login for processes it starts.
Only the runner itself pushes, and only when `push` is set in `chain.yaml`. It never forces a push, and it refuses the remote's default branch and empty remotes.

## Using agy instead of Claude Code

Set `provider: agy` and an explicit `model` (from `agy models`) in `chain.yaml` to run the Antigravity CLI instead of Claude Code.
agy reports no token counts, keeps edit tools during review (the runner undoes changes), and retries quota errors every 10 minutes; see [docs/chains.md](docs/chains.md#limits-today).

## The older YAML workflow engine

The earlier declarative DAG engine (parallel steps, nested chains, approvals and OpenCode/mock adapters) is documented in [docs/workflows.md](docs/workflows.md) and [docs/architecture.md](docs/architecture.md).

## License

MIT. Independently authored. See [LICENSE](LICENSE).
