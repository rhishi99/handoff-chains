# Roadmap

This is what works today, what is planned next, and what is not planned. The order can change.

## What works today

- **Chain runner:** run a folder of numbered `.md` briefs one after another in fresh Claude Code, Codex, OpenCode, GitHub Copilot, Gemini CLI or `agy` sessions, each in its own Git worktree and branch (`chain/<folder>`), or run several chains side by side. Cursor is not supported. OpenCode and Gemini CLI are experimental; the Gemini CLI runner has been tested only against a stand-in. See the [table of agents](chains.md#agents).
- **Checks and review:** verify that something changed, only `Allowed` files were touched, no tests were deleted, a test was added or changed (unless `Route: light` or `requireTests: false`), and named `Tests:` pass. A second fresh session reviews the diff without edit tools unless `Review: no` or `Route: light` is set.
- **Repair and parking:** run `checks` before each commit, run `final` after the last task, give a failed task one repair try, and park failing work on `parked/...` branches with one more pass at the end.
- **Routes and context:** pick models and effort per task with `Route:` (`code`, `ui`, `light`, or custom `routes`), use a Haiku `helper` agent, start sessions with `startup: light`, hand off at `handoffAt` tokens, and pass `.handoff/CURRENT.md` notes between sessions on the same brief.
- **Limits and remotes:** wait out usage limits until reset, pause at `spendCap` (Claude Code only), and push chain and `parked/...` branches when `push` is set.
- **Older YAML workflow engine:** declarative task DAGs, nested chains, approvals, and OpenCode, command, and mock adapters (`docs/workflows.md`, `docs/architecture.md`).

## What is next

- A live status view for running chains.

## What is not planned

- An OS or container sandbox. Use this tool only on code and briefs you trust.
- Automatic switching of accounts or models when a limit or failure happens.
