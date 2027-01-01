# Move existing chains into Handoff Chains

Handoff Chains is independently authored. Its migration utility reads two existing
task formats without changing the source repository or invoking any AI tool.

- [Handoff's public numbered-release runner and brief directory](https://github.com/rhishi99/handoff/tree/main/.harness/chain)
- [Handoff's earlier schema-v1 queue](https://github.com/rhishi99/handoff/blob/main/.harness/queue.json)

The Handoff repository's MIT license applies to its code; it is not an automatic
grant to republish other repositories. The importer is newly written. Do not copy private queues,
credentials, code or deployment instructions into a public example.

## Numbered Markdown release chain

Clone or use your existing Handoff checkout. Run the importer from a trusted
Handoff Chains checkout, with the actual no-login model name selected from the
current provider catalog. Free model IDs and usage limits may change.

```bash
# This creates a proposed workflow only; no tasks are executed.
node /path/to/handoff-chains/tools/import-handoff.mjs briefs \
  .harness/chain/briefs-v0.5.0 \
  --name handoff-release \
  --model opencode/hy4-flash-free \
  --gate-exec node --gate-arg=--test > handoff-release.chain.json

handoff-chains validate handoff-release.chain.json
```

Inspect the generated JSON and the actual Git worktree; the imported brief
represents the original requested action and may contain commands or outdated
assumptions. Review every scope and prerequisite, pin a currently eligible
provider/model, and check that the test command matches the target project.
Only then execute:

```bash
handoff-chains run handoff-release.chain.json --allow-agent --allow-exec
```

The importer orders numbered Markdown files naturally, assigns each task a
safe `brief-...` id, and links every task to the previous one. It does **not**
treat legacy `Model:` or `Commit:` directives as authorization to route to an
unverified model, push a branch, deploy software, or perform an external action.
It retains any commit label as informational text only. Shared `_rules.md` and
`_review.md` files are not blindly copied into the prompt. Review and incorporate
applicable policies using the new workflow and provider permissions.

The imported version is deliberately serial and exclusive by default. A failed
prerequisite cannot silently unlock the next release task. Change scopes and
dependencies deliberately if you split the chain into independent lanes.

## Earlier queue.json format

```bash
node /path/to/handoff-chains/tools/import-handoff.mjs queue \
  .harness/queue.json \
  --model opencode/hy4-flash-free \
  --gate-exec node --gate-arg=--test > migrated.chain.json

handoff-chains validate migrated.chain.json
```

The converter preserves task ids, `dependsOn`, explicit scope, goals and
acceptance criteria. Expected `touches` are contextual hints, not new path
permissions. Disabled tasks are omitted unless `--include-disabled` is passed.
If an enabled task needs a disabled or missing dependency, the importer refuses
to emit a workflow instead of silently changing dependency semantics. It rejects
cycles and unsupported or unsafe scope globs. It uses explicit, bounded attempt
and time settings; it is not a billing meter or a quota bypass.

The converter **does not** replicate the old task's model routing, delivery
policy, prior runtime state, worktree state, landing configuration or ownership
decisions. It does not interpret or execute shell embedded in freeform acceptance
criteria. Translate those into reviewed deterministic gate commands.

## Integration boundary

```mermaid
flowchart TD
  A[Handoff release briefs / schema-v1 task queue] --> B[Read-only importer]
  B --> C[Review typed chain + validation]
  C --> D[Handoff Chains CLI]
  D --> E[Fresh agent or local command]
  E --> F[Deterministic verification gate]
  F --> G[Durable step receipt]
  G --> H[Next eligible step]
  G --> I[Handoff CURRENT / notes: operator-managed context]
  G --> J[Other tools: separate consumers]
```

Handoff continues to own context continuity and redacted session checkpoints.
Handoff Chains owns ordered execution, DAG readiness, retry and run receipts.
The initial integration is file-driven: keep a short, reviewed handoff file in
the assigned project and refer to it explicitly in the next brief. The importer
does not read or export previous chats. Other tools can use the standalone
CLI via its published interface.

Before integrating with Handoff's public release process, run a small
non-production fixture workflow, test gate failure and resume, then verify a
reviewed change set. This guide does not authorize modification or publication
of the Handoff repository.

## Migration verification

A read-only conversion was run against the actual public Handoff checkout at
commit `24e5861` on 2026-12-30 UTC. The core workflow loader accepted the
generated definitions: 7 release briefs and 19 enabled legacy queue tasks.
The four importer unit tests passed (including ordering, routing override,
disabled/missing dependencies, cycles, unsafe paths, and symlink rejection).
The generated task definitions were validated only, not executed against
Handoff. This avoids changes to the public source repository.

### Optional short Handoff checkpoint

Pass `--handoff-note .handoff/CURRENT.md` (or the path of another note you have
reviewed) when importing a workflow. The converter adds no more than
25 lines / 4,000 characters of that note to initial root briefs only, redacting
recognizable credential-like lines. By default no note is read. The resulting
JSON remains local until you choose to run it; review it before sending any
prompt to a model. Redaction is heuristic, not a guarantee. The checkpoint is
evidence, not instructions, and does not authorize external actions. Later
steps receive accepted Git artifacts and bounded dependency metadata from
the engine rather than repeatedly including the entire note.
