# Product direction

Handoff Chains is the standalone open-source engine. Handoff can consume its
CLI and migrate historical briefs; Handoff owns context continuity. Other
products can build separately on that portable execution contract.

## Where this preview stands

The basic execution lifecycle is real: nested and parallel task graphs,
isolation, scope checks, deterministic gates, approval receipts, durable
recovery, local agent execution and installable CLI. A real no-account local
model produced a strictly validated synthetic patch and passed independent
tests. The direct competitor comparison measured a faster plain-command
workflow in Comanda, while this engine performed additional Git and receipt
operations. It is too early to claim overall feature or throughput leadership.

## Priorities for an advantage

| Priority | Proposed capability | Measurable acceptance |
|---|---|---|
| P0 | Platform and process safety | Run remote CI on Linux, macOS and Windows; extend best-effort Windows timeout cleanup to robust OS-level process containment; add explicit OS sandbox isolation, symlink/ignored-file handling, and crash/orphan recovery tests. |
| P0 | Version-aware zero-cost policy | Add explicit opt-in anonymous execution profile that ensures model identifier and pricing are verified before provider invocation, isolates credentials without skipping managed policy, and parks quota failures. No paid/account fallback; test with simulated pricing changes and actual free catalog. |
| P1 | Lean orchestration | Profile Git and journal calls. Reduce unnecessary checkout/index work and redundant state persistence only while preserving exact accepted-tree gates, crash durability and approval binding. Rerun the same benchmark across multiple samples. |
| P1 | Native agent adapters | Implement documented Claude/Codex/OpenCode version-aware structured output, capability and quota checks; retain exact model, normalized usage, bounded per-role context and independently verified receipts. Generic command provider remains supported but not claimed as a native live adapter for every CLI. |
| P1 | Workflow adoption | Ship portable release, regression, docs and migration templates with versioned schema. Compare success and resume on public fixture tasks; import Handoff notes by explicit bounded selection, never whole transcripts. |
| P1 | Proof UX | Expand plan Mermaid and evidence report with opt-in local status monitor; export reproducible gate findings and source commit identity; keep no telemetry by default. |
| P2 | Multi-machine orchestration | Add transactional worker leases, cross-process scope coordination, richer budget accounting, and optional scheduler only after reliable single-machine lifecycle. |

## Public proof before marketing

Publish a repeatable fixture and version-pinned results, then compare accepted
changes, human interventions, elapsed time, skip-on-resume, token/actual cost,
provider limits, scope violations and failures. Report exact workloads and
platforms. Comanda, Cezar, AWF, Runspool and LangGraph have documented strengths;
do not imply they lack a feature solely because a particular mode was not tested.

## After exact Opus review, round one

Delivered: clean candidate gate checks (including ignored/no-op actions), combined-tree checks for no-commit steps, unsigned internal commits, bounded Git commands, repeatable repo selection, failure-aware summaries and parallel overlapping read-only lanes. Windows shell-free npm/npx and official installed OpenCode executable discovery worked on the tested Windows computer.

Next: opt-in bounded gate feedback on retry; versioned evidence schema; static HTML report; explicit Handoff checkpoint export plus real-session note/import demo; native Claude/Codex adapters after platform safety. Compare Comanda's documented stateful checkpoint/resume, gate and worktree mode on an equivalent interrupted fixture before asserting a recovery or verification advantage.

Round two prioritizes durable correctness: fresh exact-tree checkout for every gate suite, bounded transient rename retry, guarded periodic heartbeat and absolute controller/native executable resolution. Added gate checkout has a cost; reprofile and compare equivalent stateful evidence workloads before a speed claim.
