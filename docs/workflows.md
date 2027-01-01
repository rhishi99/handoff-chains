<p align="center">
  <img src="../assets/banner.svg" alt="Handoff Chains - Parallel tasks. One gate." width="100%">
</p>

# Handoff Chains: YAML workflow engine

This page describes the older YAML workflow engine. For the overnight folder-of-briefs task runner, see [README](../README.md) and [Chains](chains.md).

A local, provider-neutral task-chain runner. Define a directed acyclic graph in YAML,
run independent steps concurrently, pass accepted files forward through isolated Git
worktrees, and stop at explicit approval nodes. Runs retain checkpoints, receipts
and logs.

**v0.1 local source preview (not yet published to npm or GitHub).** This is a trusted-workflow local development tool, not an operating
system sandbox. External commands and agents require explicit grants. No automatic
deployment, API-key handling or account rotation.

## Install and try

Requires Node.js 22.13+ and Git (Git is only necessary for real command/agent steps).
The package is not published. From this checkout:

```sh
npm ci --ignore-scripts
npm test
npm link
handoff-chains --version
handoff-chains validate examples/quickstart.yaml
handoff-chains plan examples/quickstart.yaml --mermaid
handoff-chains run examples/quickstart.yaml
```

For a temporary test without installing a global link, replace each invocation of
`handoff-chains` with `npm run start --`. You can also build a tarball using
`npm pack --ignore-scripts` and install the local archive.

Copy the printed run ID. The mock workflow stops at its sign-off without spending
tokens or invoking a provider:

```sh
handoff-chains status RUN_ID
handoff-chains approve RUN_ID review
handoff-chains resume RUN_ID
handoff-chains logs RUN_ID prepare
handoff-chains events RUN_ID
handoff-chains report RUN_ID --json
```

Try child-chain composition with `examples/composed.yaml` and failure/retry with
`examples/failure.yaml`. Run from the same directory or pass the same
`--home PATH` to every command to find saved state. If you ran with `--repo PATH`, repeat it on run-ID commands; `--home` explicitly selects the state directory. Runs with parked/blocked/stopped steps return nonzero even if another step waits for approval. JSON summaries list those IDs in `needsAttention`.

## Real Git workflow

Start with a clean Git checkout that has at least one commit. Ignore `.chains/` or
choose an external state directory using `--home PATH`.

```sh
handoff-chains run /absolute/path/to/examples/git-workflow.yaml --allow-exec
handoff-chains approve RUN_ID signoff
handoff-chains resume RUN_ID --allow-exec
```

The engine will not update the original branch. Review the accepted integration
commit printed by status, for example `git diff HEAD ACCEPTED_COMMIT`. To retain
accepted work as a normal branch, explicitly create one:
`git branch review-chain ACCEPTED_COMMIT`. Nothing is pushed or merged into the
original branch automatically.

## Workflow

```yaml
version: 1
name: example
maxParallel: 2
budget: {maxAttempts: 10, timeoutMs: 120000}
steps:
  - id: generate
    type: shell
    command: node
    args: ['-e', "require('fs').writeFileSync('result.txt','hello')"]
    scope: [result.txt]
    gates:
      - command: node
        args: ['-e', "if(require('fs').readFileSync('result.txt','utf8')!=='hello')process.exit(1)"]
  - id: review
    type: approval
    dependsOn: [generate]
```

Steps: `shell`, `agent`, `mock`, `approval`, `chain`. A chain step references
another workflow file relative to the parent workflow directory; child steps use
qualified IDs such as `analysis.extract`. Scope is a literal relative path prefix
(e.g. `src` or `src/**`), not a general glob language. The exclusive default is `**`.

An agent step selects `provider: opencode`, `command` or `mock`; external agents
require `--allow-agent`. OpenCode requires a model explicitly written as
`provider/model`, and must be installed separately. Check its current available
models before editing `examples/opencode.yaml`; a model's free access, credentials
and limits are external to this project. No default paid route is selected.
Generic command agents run an argv array with the prompt appended as a final argument,
and need both `--allow-exec` and `--allow-agent`.

See [Technical architecture](architecture.md) for state and recovery, safety
boundaries, workflow schema and known limitations.

## What is working

| Capability | v0.1 evidence |
|---|---|
| Declarative chains | YAML/JSON validation, cycle checks, nested child-chain barriers |
| Parallel execution | Disjoint writer scopes and overlapping read-only lanes; isolated Git worktrees and combined-tree gates |
| Preview and proof | Static DAG/wave preview and Mermaid; portable evidence report with receipt/log digests |
| Durable control | States, attempt receipts, logs and events; approval, stop, retry and resume |
| Verification | Every gate starts from the exact candidate checkout; combined-tree verification, scope detection and Git commit receipts |
| AI adapters | OpenCode structured output, generic commands and offline mock; explicit model selection |
| Migration | Real Handoff source conversion: seven versioned briefs and nineteen enabled legacy queue tasks |
| Local-model proof | Real no-signup Qwen/llama.cpp patch on a synthetic fixture, gate + dependent checks pass |
| Launch packaging | Opus-reviewed Interchange branding/site, original evidence/demo, local Claude Code/Codex/OpenCode skills and manual Pages deployment |

No paid API or authentication is needed for the mock quickstart, deterministic
command fixture, or the downloaded local-model example. Hosted free availability
is external and not guaranteed. See [proof and limitations](../site/proof.html).

## Start with a free model

```sh
handoff-chains doctor --json
handoff-chains models --free --json
handoff-chains models --free --prefer opencode/hy4-flash-free --json
```

Discovery intersects the installed signed-out OpenCode list with the official
zero-price text catalog. Recheck and explicitly set the chosen model in a
reviewed workflow; the runner never silently substitutes a paid model. This
is not a billing firewall. The hosted OpenCode smoke reached its quota, and a
local OpenCode small-model trial failed to edit. The real passing no-signup
LLM example uses the [generic controlled local adapter](../examples/local-model/README.md).
See [free model discovery](FREE-MODELS.md).

## Use with Handoff, Claude Code and Codex

- [Migrate existing release briefs and queue tasks](migrate-handoff.md).
- [Claude Code, ChatGPT Codex and OpenCode local skill/plugin setup](PLUGINS.md).
- [Local distribution, SEO and manual GitHub Pages](DISTRIBUTION.md).
- [Contributing](../CONTRIBUTING.md) and [security boundaries](../SECURITY.md).

## Competitive evidence

[Measured Handoff Chains vs. Comanda comparison](benchmarks/competitor-benchmark.md) and [final recheck](benchmarks/FINAL-CHECK.md): 16/16 measured command workflows passed per comparison. Comanda's plain command mode was faster in this fixture; Handoff Chains additionally isolated Git changes and preserved durable per-step evidence. See the [product roadmap](ROADMAP.md) for the next reliability and efficiency work.

## Demos

[24-second illustrative concept](../site/assets/demo.mp4) ·
[28-second edited recap of real local-model test evidence](../site/assets/verified-demo.mp4).
The second clip presents actual receipts and test output; neither is represented
as a live terminal screen recording.

See the [site source](../site/index.html) and [proof page](../site/proof.html).
The branding and workflow take inspiration from the existing, separate
[Handoff project](https://github.com/rhishi99/handoff); its source remains
unchanged.

## License

MIT. Independently authored. See [LICENSE](../LICENSE).

**Retry boundary:** a run uses its immutable saved workflow and accepted Git commit. Retry can resolve an external/transient cause, but editing the YAML or original source does not change an existing run. Start a new run after such changes.
