# Changelog

## 0.3.0 (2027-01-02)

- Chains can run Codex and GitHub Copilot CLI: set `provider: codex` or `provider: copilot` in `chain.yaml`.
- Experimental: `provider: opencode` and `provider: gemini`. OpenCode reviews have not finished in a live run yet, and Gemini CLI has been tested only against a stand-in.
- A silent OpenCode wait on a usage limit is treated as a limit, not a timeout.
- `docs/chains.md` has a table of what each agent reports and accepts. `helper`, `spendCap` and `startup` stay Claude Code only.

## 0.2.0 (2027-01-01)

- First release on npm: `npm install -g handoff-chains`.
- `spendCap` in `chain.yaml` pauses the chain at an amount in US dollars. The report shows the cost of each task. Claude Code only.
- Fixed: a brief parked twice within one second stopped the chain.
- `Route:` in a brief picks the model and effort: `code`, `ui`, `light`, or your own under `routes`.
- Work sessions get a Haiku `helper` agent for long files and test runs.
- Reviews and `requireTests` are on by default. `Route: light` skips both. Turn them off with `Review: no` in a brief, or `review: false` and `requireTests: false` in `chain.yaml`.
- `checks` run once, just before the commit, instead of after every try.
- Sessions start without personal settings and unused tools (`startup: light`).
- Chains: run a folder of briefs with fresh Claude Code sessions, checks, review, one repair, parking and a second pass.
- `push: origin` in `chain.yaml` saves the chain's own branches to a remote after every task. Off unless set; `init` sets it when `origin` exists.
- Chains can run agy instead of Claude Code with `provider: agy` in `chain.yaml`.
- A session that reaches `handoffAt` tokens hands its work to a fresh one. Usage limits are waited out to their reset time.
- A session that ends early passes its `handoff` note from `.handoff/CURRENT.md` to the next one; `.handoff/` changes are never committed.
- agy sessions recognise the same usage-limit messages as Claude Code sessions.
- `handoff-chains check` accepts `--repo <path>`, like `run`.
- `examples/chain/` holds a small chain folder you can copy.

## 0.1.0 — Windows revision (unpublished)

- Two exact Opus reviews and three-palette mockups; Interchange identity, responsive site, new historic-evidence poster.
- Fresh exact candidate checkout for every gate; combined checks even for no-commit steps.
- Bounded state rename retries, guarded periodic checkpoint, unsigned Git, absolute native paths, shell-free Windows npm/npx/OpenCode, and best-effort timeout tree cleanup.
- Repeatable repo selector, failure-aware summary, reader lanes and immutable retry boundary.
- Local Windows suite and package acceptance passed with platform skips.

## 0.1.0 — local source preview (unpublished)

- Versioned YAML/JSON task DAG, nested chains, parallel scope reservations.
- Isolated Git worktrees, deterministic test gates, serialized integration,
  durable state, receipts and event logs, explicit approval and retry.
- OpenCode, generic command and mock adapters. No automatic provider fallback.
- Read-only conversion of Handoff release briefs and legacy task queues.
- Catalog-plus-anonymous OpenCode free-model discovery and offline doctor.
- Skills and local plugin packaging for Claude Code, Codex and OpenCode.
- Controlled no-account local Qwen/llama.cpp example and recorded test evidence.
- Original logo/banner, GitHub Pages-ready source preview, and demo assets.

Limitations: local preview; no OS sandbox, distributed scheduler or automatic
deployment. External hosted free model requests may fail quota or change price.
