# Handoff Chains vs. Comanda: measured OSS CLI comparison

**Decision:** Handoff Chains is a credible, differentiated local-first workflow MVP, but not yet a feature or throughput leader. The direct competitor, Comanda, completed an equivalent command payload faster in this tiny test. Handoff Chains performed extra verified work (three independently accepted Git commits, four attempt receipts, and preserving the original checkout) and recovered from a failed step without redoing accepted predecessors. This is a useful product trade-off, not proof of overall superiority.

## 1. Reproducible environment and scope

- Handoff Chains 0.1.0, exact core commit `6f27c5c98784fd99360e86986ec79f2c8c0791fc`, independent detached clone, `npm ci --ignore-scripts`, no edits to the source project.
- Comanda `v0.0.263`, exact release source `0a3cd8518ab311ab370bf503a66a6abf30c942a5`; installed publisher's 14.88 MB Linux AMD64 release archive after verifying SHA-256 `417b74089d0e0c04964427fd8e087a5644bfdd24640b9baf2fcd74e852686e49`. Actual `comanda version` printed `v0.0.263`.
- Linux x86_64, 9 CPU cores, 9.7 GiB RAM. Node 24.24.0; child processes used `/usr/bin` Python 3.13.5 and Git 2.47.3. Both CLIs ran with isolated HOME and an explicitly minimal environment. No signup, provider credentials, AI model calls, network tasks, or live source projects. Shared cloud hardware, not reserved benchmark hardware.
- Three measured fresh-HOME and five measured reused-HOME repetitions per engine; one additional untimed warmup per engine before reused-HOME samples. Every trial started a new CLI process and fresh committed fixture; Handoff Chains also started independent run state. Alternate execution order by repetition. Installation, fixture initialization and post-run assertions are excluded; wall latency includes CLI startup and native orchestration/exit. OS page caches were not flushed; “fresh HOME” is not a true machine-cold benchmark.

Same workload and independent output assertions in both engines:

```text
root A (write alpha; 150 ms sleep) ─┐
                                      ├─ C (check A+B; write alpha+beta; 150 ms) ── verify (150 ms)
root B (write beta; 150 ms sleep) ──┘
```

The two roots each record their timing in their own scoped JSON file. C and verify supply serial JSON timing markers. All four commands are the same trusted Python script, invoked with `python3 -B bench_task.py <step>`. C validates both inputs; verify checks all three exact output files. No dummy AI session. The critical-path intentional sleeps total 450 ms. All final measured trials verified positive root overlap, C after both roots, verify after C, and correct data.

Handoff Chains executes each writing step in an isolated Git worktree, validates the declared path scope, lands an accepted commit to a separate integration workspace, and saves a durable receipt for every attempt. Comanda's plain command-only mode in this trial was `model: NA`, explicit `tool.allowlist: [python3]`, and parallel group followed by sequential steps. It ran the same commands directly in the disposable checkout. Therefore timings compare end-to-end command workloads, **not equal isolation, persistence or Git semantics**. Handoff's scope is a changeset control, not an OS sandbox; scripts were explicitly trusted.

## 2. Measured results

| Configuration | Handoff Chains median (range) | Comanda median (range) | Repetitions per tool |
|---|---:|---:|---:|
| Fresh HOME | 1,091.301 ms (1,075.604–1,109.541) | 626.562 ms (623.339–821.653) | 3 |
| Reused HOME | 1,086.757 ms (1,017.904–1,276.522) | 728.698 ms (625.093–961.409) | 5 |

| Verified metric | Handoff Chains | Comanda plain commands |
|---|---:|---:|
| Passing measured runs | 8/8 | 8/8 |
| Median individual task time | 150.687 ms | 150.722 ms |
| Median A/B overlap | 128.582 ms | 148.165 ms |
| Median span from first task start through verify end | 804.850 ms | 609.841 ms |
| Accepted integration commits per run | 3 | 0 (not requested in plain command workflow) |
| Durable step receipts observed per run | 4 | No equivalent receipt observed in this plain run |
| Original committed checkout unchanged and clean | 8/8 | 0/8 (deliberately writes in its disposable fixture checkout) |

Observed median extra end-to-end latency of Handoff Chains was 464.739 ms for fresh homes and 358.059 ms for reused homes (about 1.74× and 1.49× the Comanda median respectively). This is a measured gap, not attribution: isolated Git lifecycle, state journaling and process overhead are plausible contributors, but internal calls were not profiled. On real agent tasks lasting minutes, this absolute difference may be small, but no real workload throughput or LLM cost conclusion follows from this microbenchmark.

**Measurement issue disclosed:** an initial exploratory series stopped after 11 complete trace records because one Comanda parallel stdout timing marker was absent even though its artifacts were correct and its exit status 0. I reran both tools with independent root timing files; all 16 final repetitions passed, with no missing stdout markers in the final series. No timing from the initial series is in the final medians. This is an observed logging/aggregation caveat, not a claim of artifact loss. Raw per-run timings, flags, and recovery evidence are in `benchmark-results.json`.

## 3. Failure and recovery, tested with both real CLIs

Exact same fixture and commands, except C exits 17 when an external, scratch-only synthetic readiness marker is missing. The marker is supplied only after the initial run has failed. No concurrent writes or retries against external services.

| Stage | Handoff Chains | Comanda ordinary `process` |
|---|---|---|
| Initial attempt | Exit 1; a/b complete; c parked, `exit 17`; verify blocked | Exit 1; only a/b artifacts; failure reported; verify not run |
| Operator action | Create readiness marker; `retry <run> c` then `resume <run> --allow-exec` | Create marker; run same ordinary workflow again |
| Final output | Correct and complete, a/b each one attempt, c two attempts, verify one attempt | Correct and exit 0; a/b timing files show that both roots re-executed |
| Durable evidence | 5 attempt receipts; original source unchanged and clean | Full rerun gave correct artifacts in the disposable checkout |
| Initial failure latency | 663.635 ms | 324.966 ms |
| Retry/recovery latency | Explicit retry 104.940 ms; resume 650.988 ms | Full rerun 620.767 ms |

The useful evidence is avoided recomputation of **already accepted** work and explicit retry boundaries, not that Handoff is always faster during recovery. Comanda documents checkpoint, quality gates, and resume for its **stateful agentic-loop** mode; that different mode was not benchmarked or ruled out here. 

### Fairness check on Comanda Git worktree support

Comanda's [pinned README](https://github.com/kris-hansen/comanda/blob/v0.0.263/README.md) advertises worktrees; its own [pinned generation guidance](https://github.com/kris-hansen/comanda/blob/v0.0.263/utils/processor/generation_guidance.go) shows a top-level `worktrees:` mapping, and a [worktree handler exists](https://github.com/kris-hansen/comanda/blob/v0.0.263/utils/processor/worktree_handler.go). I attempted the documented named-worktree shape (`repo: .`, `trees: [{name: lane, new_branch: true}]`, `cleanup: false`, sequential step `worktree: lane`) on a new committed disposable repository. The binary failed validation, treating `worktrees` as an ordinary step missing `input`, `model`, `action`, `output`; exit 1, no worktree created and original HEAD unchanged. Its pinned [custom YAML decoder](https://github.com/kris-hansen/comanda/blob/v0.0.263/utils/processor/dsl.go#L141-L248) lacks a `worktrees` case despite the declared worktree type. Hence I used its supported plain command mode and explicitly label unequal semantics. This is a specific release/config finding; not a general claim that all Comanda isolation mechanisms are unavailable.

Additional observed pinned-version behavior: a mixed YAML probe placed a sequential step before a parallel group, but Comanda executed the parallel group first. Its [executor source](https://github.com/kris-hansen/comanda/blob/v0.0.263/utils/processor/dsl.go#L1095-L1102) explicitly processes parallel groups before serial steps. The matched DAG deliberately uses independent parallel roots followed by serial work, so neither competitor receives an ordering advantage.

## 4. Competitor capability comparison

These rows combine the concrete benchmark/core behavior with current official competitor documentation. Only Handoff Chains and Comanda's specified command modes were run here. Documentation is not independent verification, and a feature not exercised is not necessarily missing.

| Product | What it is best at | Concrete capability evidence | Relative trade-off for Handoff Chains |
|---|---|---|---|
| **Handoff Chains 0.1** | Local repeatable CLI coding/command tasks with audited acceptance | Real command workload, per-step Git isolation, write scopes, durable attempt receipts, explicit retry; separate earlier real local Qwen controlled patch through generic provider with independent tests | Simpler repository-specific task handoff, but immature provider integrations, UI, hosted collaboration, and production hardening. No claim of arbitrary autonomous coding quality. |
| **Comanda v0.0.263** | Rich declarative AI/CLI pipelines on terminal, local models, batch and data processing | Real tested parallel+sequential plain commands and failure propagation; documentation: agentic loops, model/provider routing, prompt refinement, quality gates, stateful checkpoints, memory/index/graph, chart, MCP/HTTP; named worktree syntax probe failed in this specific release | Faster tested plain command run; much broader documented workflow surface. Handoff's precise per-step file-scope, acceptance-commit and resume semantics help its narrower use case; not exclusive competitor claims. |
| **Cezar (OSS)** | Multi-agent coding cockpit across repository tasks | Documentation: YAML agent/check/PR/CI workflows, per-task Git worktrees, persistent task queue, streaming UI, bounded retries, numerous native CLI backends, shell/browser checks, scheduler/integrations; real agents generally need an existing authenticated CLI | More polished visual and agent ecosystem. Handoff can focus on auditable local CLI workflows before adding a service/UI, rather than trying to clone the entire cockpit. No benchmark of Cezar. |
| **Runspool (OSS)** | Local durable script/task automation | Documentation: SQLite-backed state, plugin steps, queues, retries, logs, pause/resume, JSON and approval gates | Overlaps strongly with durability/pause/retry. Handoff's repository worktree/accepted commit focus can be clearer, but should not claim to be the sole lightweight durable CLI. No benchmark. |
| **LangGraph (OSS)** | Custom programmatic agent graphs with typed/stateful execution | Official docs: shared state nodes/edges, deterministic and model nodes, streaming, checkpoints, replay, human interrupts, and durable per-task writes in parallel super-steps | Mature general orchestration building blocks. Handoff's YAML/CLI and repo-scoped release-aware workflow offer less programming/setup for this narrow job; not a replacement for LangGraph's general graph/runtime capabilities. No benchmark. |

Sources: [Comanda repository and documentation](https://github.com/kris-hansen/comanda/tree/v0.0.263), [tool examples](https://github.com/kris-hansen/comanda/blob/v0.0.263/examples/tool-use/tool-input-example.yaml), [agentic-loop recovery guide](https://github.com/kris-hansen/comanda/blob/v0.0.263/examples/agentic-loop/README.md), [Cezar repository](https://github.com/open-mercato/cezar), [Cezar reference](https://github.com/open-mercato/cezar/blob/main/docs/reference.md), [Runspool PyPI](https://pypi.org/project/runspool/0.3.0/), [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview), [LangGraph checkpoints](https://docs.langchain.com/oss/javascript/langgraph/checkpointers).

## 5. Three highest-value MVP opportunities

1. **Reduce per-step orchestration overhead without compromising acceptance.** Profile time by checkout/worktree setup, commands, Git stage/commit/land and receipt writes on small/large repositories. The observed subsecond latency gap is real for tiny steps. Consider a strictly opt-in read-only, immutable snapshot/shared-worktree mode for verified non-writing steps or batching trusted cheap checks without bypassing scopes, gate integrity, or source preservation. Acceptance target: repeat the exact microbenchmark after instrumentation, demonstrate reduced median overhead, and pass isolation/recovery regression tests. Do not remove durability by default to win a benchmark.
2. **Make agent adapters first-class, evidence-led and budgeted.** Keep generic command adapter; add native, version-aware Claude Code/Codex/other CLI support with structured events/session IDs, exact model and effort selection, provider usage, typed quota/auth/timeout/silence failures, bounded retries and cancellation, and explicit approval before switching models/cost. Do not count model prose or exit 0 as implementation; require artifact/test proof. Earlier real local-Qwen and OpenCode tests already reveal why: constrained local patch success, but OpenCode text-only alleged tool call/no edit and hosted quota blocked. Test using mocks first; measure local no-account flows separately; don't claim multi-provider parity until validated.
3. **Make run status and decisions easy to inspect and automate.** A deterministic `graph`/`plan --json` or Mermaid view showing dependencies, scopes, budgets and approval gates; a documented, stable JSONL event schema separating tool outputs from control events; per-step receipt/evidence links, retry reason and exact resume command; optional compact TUI later. Leverage the tested durable receipts and explicit dependencies. Competing tools already provide broad chart/UI/memory; prioritizing a comprehensible execution trace and simple integration (e.g. CI or shell) differentiates a focused CLI before expanding.

## 6. Reproduce the benchmark

Use `reproduce/` (authored trusted synthetic scripts plus both YAML workflows; no binaries, weights, credentials or logs). Install the official Comanda release and pinned Handoff Chains commit separately. Example Linux shell commands from this report directory (use a scratch output location without spaces for the Comanda command-string recovery probe):

```sh
# Download and verify Comanda without invoking an installer script.
TOOLS=$(mktemp -d)
curl -fL --max-time 90 https://github.com/kris-hansen/comanda/releases/download/v0.0.263/comanda-linux-amd64.tar.gz -o "$TOOLS/comanda.tar.gz"
printf '%s  %s\n' 417b74089d0e0c04964427fd8e087a5644bfdd24640b9baf2fcd74e852686e49 "$TOOLS/comanda.tar.gz" | sha256sum -c
tar xf "$TOOLS/comanda.tar.gz" -C "$TOOLS" --no-same-owner --no-same-permissions
"$TOOLS/comanda" version

# Obtain the pinned Handoff Chains source via your authorized checkout/clone.
# Use a new clone, not your live working copy.
git clone --no-hardlinks /path/to/handoff-chains "$TOOLS/handoff"
git -C "$TOOLS/handoff" checkout --detach 6f27c5c98784fd99360e86986ec79f2c8c0791fc
(cd "$TOOLS/handoff" && npm ci --ignore-scripts --no-audit --no-fund)

# Real CLI executions, each with fresh synthetic Git fixture and timeout.
python3 -B reproduce/benchmark.py --node "$(command -v node)" \
  --handoff "$TOOLS/handoff/bin/handoff-chains.js" --comanda "$TOOLS/comanda" --out "$TOOLS/results"
python3 -B reproduce/recovery.py --node "$(command -v node)" \
  --handoff "$TOOLS/handoff/bin/handoff-chains.js" --comanda "$TOOLS/comanda" --out "$TOOLS/recovery"
```

Commands actually executed by the fixture driver include Handoff `run <yaml> --repo <fixture> --home <state> --allow-exec --json` and Comanda `process comanda.yaml`. All test artefacts are disposable; inspect the driver before running. The driver records wall time and exact artifact checks, not token consumption. The simulated recovery uses a scratch-only readiness marker, and ordinary Comanda rerun is not the same as its documented stateful loop resume mode.

**Unmeasured:** real agent quality and model cost, arbitrary repo sizes, machine-cold I/O, model-provider reliability, transactional crash behavior over long runs, advanced Comanda loops/other worktree modes, cross-platform support, and performance of all other alternatives. Do not interpret these small local samples as an OSS leaderboard.
