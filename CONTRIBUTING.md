# Contributing

Handoff Chains welcomes small, reviewable improvements. It is a provider-neutral
local workflow engine and not a hosted agent service.

1. Read `AGENTS.md`, `README.md`, [docs/chains.md](docs/chains.md) and [docs/architecture.md](docs/architecture.md).
2. Inspect branch/dirty work before changes; prefer a separate worktree.
3. Reproduce a problem with a synthetic, non-sensitive fixture.
4. Add targeted tests for changes in state transitions, process lifecycle,
   scope/landing, discovery, permissions or CLI behavior.
5. Run `npm ci --ignore-scripts`, `npm test`, and for CLI packaging changes
   `npm run verify:package`. A provider-dependent live test is opt-in;
   ordinary CI makes no inference call and uses no API credentials.
6. Report actual command outputs, skipped checks and unsupported platforms.
   Scope changes are not an OS sandbox. Do not claim security or speed without
   a suitable experiment.

Do not include private source code, customer material, keys, model
weights, real conversations, or provider logs with secrets. This repository
is MIT-licensed; contributions must be compatible with that license.
