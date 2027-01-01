# Architecture: v0.1 local runtime

Handoff Chains is an independently authored Node.js ESM command-line program.
It is deliberately a small local workflow engine, not a hosted job platform.
It separates a declarative task graph from executable adapters, deterministic
completion rules, operator approval and durable local history.

## Component overview

```mermaid
flowchart TD
    U[Operator / CLI] --> V[Workflow parser + strict schema]
    V --> E[Expand nested chain DAG]
    E --> P[Explicit execution permission check]
    P --> S[Dependency scheduler + scope reservations]
    S <--> D[(Per-run state.json)]
    S --> L[Append-only events.jsonl]
    S --> C{Step type}
    C --> M[Mock adapter]
    C --> A[Approval checkpoint]
    C --> W[Detached Git attempt worktree]
    W --> R[Shell / command / OpenCode adapter]
    R --> X[Exit status + adapter output]
    X --> F[Scope + read-only check]
    F --> G[Deterministic gate commands]
    G --> T[Exact accepted tree]
    T --> I[Serialized integration landing]
    I --> J{Concurrent earlier landing?}
    J -->|yes, gates configured| K[Combined-tree gates in isolated validation worktree]
    J -->|no| Q[Durable receipt]
    K -->|pass| Q
    K -->|failure| B[Rollback candidate + park/retry]
    M --> Q
    Q --> D
    A -->|operator approves exact binding| D
    B --> D
    D --> H[status / logs / events / resume / retry]
```

| Module | Responsibility |
|---|---|
| `bin/handoff-chains.js` | CLI validation, permission flags, run lifecycle, JSON/human reports, SIGINT/SIGTERM stop requests |
| `src/config.js` | Strict version 1 YAML/JSON, duplicate/unknown fields, ID and path checks, dependency cycles, child-file containment |
| `src/engine.js` | Child expansion, readiness, overlap reservation, attempt/budget scheduler, approvals, retries, exclusive landing, recovery |
| `src/state.js` | Immutable definition digest, atomic JSON/fsync, run lock, markers, logs, receipts, event stream |
| `src/workspace.js` | Committed Git base, detached worktrees, trackable file scope, exact-tree hash, cherry-pick and controlled rollback |
| `src/adapter.js` | Mock, command and OpenCode invocation; allowlisted environment, no shell parsing, timeout/process termination, JSONL verification |

## Workflow format (version 1)

| Field | Type | Default / rule |
|---|---|---|
| `version` | integer | Required; 1 |
| `name` | string | Required lowercase slug, up to 64 characters |
| `maxParallel` | integer | 1, maximum 16 |
| `budget.maxAttempts` | integer | 50 across expanded executable steps and all retries/resumes; approval/barrier transitions do not consume attempts |
| `budget.timeoutMs` | integer | 3,600,000 cumulative active ms; idle time between commands excluded |
| `steps` | array | 1–1000 items per workflow, ≤3000 expanded steps |
| `steps[].id` | string | Unique lowercase slug |
| `type` | enum | `shell`, `agent`, `mock`, `approval`, `chain` |
| `dependsOn` | array of IDs | Empty |
| `scope` | array of relative path prefixes | `["**"]` (exclusive); `path/**` equals prefix `path` |
| `writes` | bool | True for shell/agent/chain, false for mock/approval; read-only sets false |
| `timeoutMs` | integer | 120,000 per executable attempt including gates; ≤86,400,000 |
| `maxAttempts` | integer | 1 per retry round, ≤20; explicit retry resets round, not global budget |
| `command`, `args` | string, string array | Shell step or generic command provider |
| `provider` | enum | Agent only: opencode, command, mock |
| `model` | string | Required explicit provider/model for OpenCode |
| `prompt` | string | Required agent prompt; accepted dependency metadata is appended |
| `gates` | array | Optional executable commands with argv arrays; no file changes allowed |
| `workflow` | relative path | Child chain; YAML/JSON, under root definition directory, maximum nesting depth 8 |
| `mock` | object | Optional `{failAttempts,delayMs,output}` on mock type/provider |

Unknown keys, duplicate IDs, dependencies on missing IDs, cycles, path traversal,
YAML aliases and invalid bounds are refused. Chains expand to qualified IDs
and a barrier; the root MaxParallel and budget govern the entire expanded graph.
Child-level budget/parallel fields are parsed but not independent quotas; chain
node attempt/time fields do not create a separate budget. All child write scopes
must fit inside the parent scope and respect its read-only flag.

## Run lifecycle and state

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> running: eligible + resources + permissions
    pending --> blocked: dependency parked/stopped
    pending --> waiting_approval: approval node eligible
    waiting_approval --> complete: explicit approve
    running --> complete: gate evidence + accepted receipt
    running --> pending: attempt failed, retries remain
    running --> parked: exhausted / uncertain / failure
    running --> stopped: explicit stop
    parked --> pending: explicit retry
    stopped --> pending: explicit retry
    blocked --> pending: retry ancestor
    complete --> [*]
```

State is in `.chains/<run-id>/` relative to the CLI directory by default;
`HANDOFF_CHAINS_HOME` or `--home` override it. Use the same state directory
on every command. Each run persists:

- `state.json`: schema version, hashed workflow snapshot, Git root/base/accepted HEAD,
  state for every step, attempts, round counts, elapsed active time, reasons,
  workspace, logs, receipt paths and approval bindings.
- `events.jsonl`: timestamped step, gate, approval and run transitions.
- `logs/<step>-<attempt>.log`: raw subprocess output; for OpenCode, the primary log holds structured stdout, and `<step>-<attempt>-stderr.log` keeps diagnostics separate. Gate/combined gate logs are separate. The CLI `logs` command shows both.
- `receipts/<step>-<attempt>.json`: immutable-by-convention success/failure receipt
  with exit code, reason, commit and integration head as applicable.
- `run.lock` and `STOP`: local single-run lock and interruption request.
- `workspaces/`: retained isolated attempts and validation worktrees.
- `integration/`: detached accepted combined worktree.

Atomic state replacement writes to a unique temp file, fsyncs the file and
best-effort fsyncs the directory. Per-run lock uses exclusive file creation and
records a PID and nonce. A stale or unreadable lock fails closed: there is no automatic compare-and-rename lock reclaim. Verify that the recorded controller and every child are inactive, stop all other operators, remove that run's `run.lock`, then resume. Uncertain attempts still park for inspection rather than silently replay. This is local-process coordination, not a multi-host lease. Keep state on a trusted local filesystem.

Completed steps are not silently executed again. Recovery recognizes a durable
successful receipt or an integration patch demonstrably landed immediately
after a saved intent. An uncertain external attempt without a verified receipt
is parked for inspection and explicit retry. If a combined gate was interrupted,
a provable provisional landing is rolled back and parked. Recovery fails closed
for unexpected or dirty integration state. Process stop requests preserve
attempts and state; explicitly retry interrupted steps after inspecting logs.
Automatic retries within one round are allowed only by the declared maxAttempts.

No exactly-once guarantee is possible for arbitrary external side effects. The
engine records idempotent **completion**, not idempotency of arbitrary commands;
design each retryable command to be safe to rerun. A hard kill can leave a child
process alive; inspect the retained workspace and process list before retry.
The cumulative active-time budget is checkpointed at boundaries and each second,
rather than a billing meter; downtime excluded, a hard crash may lose up to the
last checkpoint interval.

## Git, dependencies and handoff

A shell or executable agent requires a clean committed Git repo. We create a
detached integration worktree from its initial HEAD and never update its original
branch. Each attempt starts from the currently accepted integration commit,
in a separate detached worktree. Independent non-overlapping scopes and overlapping read-only lanes may run in parallel; intersections with a writer serialize for safety. Dependencies advance only when
every referenced step is complete. Parked and stopped prerequisites block their
descendants; unrelated steps may continue.

The adapter receives the explicit prompt plus bounded (≤30 direct dependencies,
≤4,000 characters) IDs, statuses and accepted commit hashes. It sees accepted
tracked files in its isolated worktree. Raw logs and secrets are not automatically
injected into prompts. For a durable file-driven handoff, explicitly ask an upstream
step to produce a scoped, committed Markdown or JSON artifact, and have the downstream
prompt read its relative path. Logs stay local and are available by explicit CLI
request.

Changes are checked against scope, read-only policy and configured gate commands
by their actual exit code. Gates must not change the accepted tree. Every gated step snapshots the attempt and starts its gate suite from a fresh detached checkout of that exact commit (or base for a no-op). Ignored files, untracked empty directories and index-hidden edits from the action cannot supply gate evidence. Gates may create their own ignored build artifacts within a suite, but those never land. This adds one isolated worktree per gated attempt; correctness takes priority over raw command timing, and ungated attempts avoid this extra checkout. Changed
symlink paths/submodule entries are refused. The exact accepted tree is committed
in the attempt worktree and cherry-picked under an integration lock. When another
step has landed since the attempt base, this step's own configured gates are
rerun on a detached validation worktree from the combined tree, even for a no-commit read-only step. Failed candidate landing rolls back only that candidate. Internal Git commits are unsigned and Git commands have a finite 120-second per-command timeout; original signing preferences remain unchanged. Gates are not a repository-wide test oracle: add a final
read-only integration test step depending on all writers for your required full
suite.

An approval can be requested only after its dependencies complete. The approval records the immutable definition digest and integration HEAD. If other changes land before approval, its request is refreshed and a second explicit approval is required. Status records `approval.approvedHead` and `approval.approvedAt` when approved. An approval is permission to proceed from that reviewed snapshot, **not a lock on future integration changes**: dependent or independent writers may land after approval. For final sign-off, make a full read-only verification step depend on every writer, then make the approval depend on that verifier. Approvals are local operator actions, not cryptographically signed multi-user approvals.

## Provider adapter boundary

- Shell: `spawn(command, args, {shell:false})`; requires `--allow-exec`. On Windows, known npm/npx shims resolve to adjacent npm Node entries (which may differ from custom wrapper-selected versions), and the official npm-installed OpenCode shim resolves to its native executable. Other script shims require an explicit native executable or Node script. No shell argument parsing.
- Generic command agent: argv plus the augmented prompt as final argument;
  requires both external grants. Exit code is its completion convention; add
  deterministic file or output tests as gates.
- OpenCode: `opencode --pure run --model PROVIDER/MODEL --format json --dir WORKTREE PROMPT`.
  Require a configured executable (override with `HANDOFF_CHAINS_OPENCODE_BIN`).
  The engine validates stdout JSONL events (stderr diagnostics are retained separately), nonempty response evidence, no error event
  and a final `step_finish` with reason stop; an empty successful exit is not a pass.
  Pure mode avoids loading ambient project/provider custom instructions where supported;
  prompts must explicitly carry needed instructions/context. No model aliases
  are automatically substituted or accounts rotated. External provider availability,
  pricing and quota are not guaranteed.
- Mock: deterministic local output, optional artificial delay or failures. Tests
  do not require remote provider availability.

## Safety and limitations

- **Trusted workflows only.** Explicit grants are permissions, not a sandbox.
  Git worktrees, changed-file scope, read-only checks and gate tree comparison are
  post-execution acceptance controls. A malicious subprocess could access other
  files, Git configuration, existing credentials, network or processes outside its
  worktree, or make external changes. Run untrusted code only in an independently
  managed restricted container/VM. No OS sandbox is implemented by this project.
- Git scope checks cover tracked and non-ignored untracked files and reject changed
  symlinks/submodules. Ignored files, network effects and pre-existing symlink targets
  are not comprehensively protected or audited. No automatic source checkout cleanup,
  push or deployment occurs. Review and retain accepted commits intentionally.
- Child commands receive an allowlisted basic environment. API credentials or
  arbitrary environment variables are not forwarded, but HOME/XDG/PATH are
  available to tools (they may use their configured auth). Do not put secrets into
  workflows, command arguments, prompts, or outputs. Log files are local plaintext
  and not a complete redaction/security system.
- No automatic independent-model-family verification or semantic AI verdict proof.
  A read-only agent can review, deterministic gates test actual behavior, and
  human approval is an explicit barrier. For v0.1 the operator chooses the models
  and review policy; no hidden fallback or spend occurs. Budget is time and attempt
  count, not provider billing or token balance.
- No public API server, distributed lock, OS scheduling, automatic account
  management, remote runner, or hosted workflow service. No arbitrary conditionals
  or graph mutation after a run is created. Local Git worktrees and logs are
  retained for inspection; no automatic pruning. Use Git's worktree utilities
  manually after retaining desired commits.
- POSIX timeout/stop sends TERM to the process group, then preserves a 500 ms grace period and sends KILL if descendants remain even when the leader exits. A normal leader exit with an active same-group descendant also fails closed and terminates the group before acceptance; commands must wait for their subprocesses. Processes that intentionally detach into another group can escape this mechanism. Windows timeout/stop attempts best-effort recursive `taskkill /PID … /T /F` on a still-running spawned child, with direct-child fallback. Normal Windows leader exit or deliberately detached descendants are not contained; use OS-level isolation for stronger guarantees. Scope comparisons are literal and case-sensitive.
  Linux and Windows local suites have been run with documented platform-specific skips; macOS and remote CI remain unverified.


## Preview and portable proof

`handoff-chains plan workflow.yaml --json` exposes validated task dependencies,
conservative potential execution waves, required grants and declared budget
without launching work; `--mermaid` emits an editable diagram. Waves are not
a promised runtime schedule, because approvals, gates and retries are dynamic.

`handoff-chains report RUN_ID --json` reports states, the workflow digest,
accepted/observed integration HEAD, recorded approvals, gate outcomes and
SHA-256 digests of bounded retained local receipt/log files. It excludes
raw prompts/logs and absolute workspace paths. It is a locally produced evidence
summary, not a signed remote attestation. Verify the accepted tree and inspect
the retained evidence before release.

The engine avoids allocating task worktrees for pure internal mock steps without
filesystem gates; real command and agent work retain isolated worktree checks.

### Controller hardening (second Opus round)

State replacement retries EPERM/EACCES/EBUSY rename errors with a bounded 125ms wait budget. Periodic elapsed-time checkpoints are best effort and log a warning event if possible; strict transition checkpoints still fail rather than pretend persistence succeeded. Controller Git resolves once to an absolute executable selected from absolute PATH directories. Bare Windows native tools resolve absolutely rather than searching the task cwd; explicit executable paths remain the trusted workflow's selection. This prevents reproduced cwd executable-shadowing cases, not a general subprocess or hostile PATH sandbox. Retry retains the immutable definition and current accepted Git snapshot; editing source/YAML requires a new run.
