# Final command benchmark recheck

The original [competitor benchmark](competitor-benchmark.md) ran the matched
four-command fixture against Handoff Chains core `6f27c5c` and Comanda
`v0.0.263`. The same benchmark was rerun using Handoff Chains `98b024c`,
after subprocess hardening, graph/report features, the pure-mock fast path,
and removal of redundant Git indexing for ungated task attempts.
Comanda binary, fixture script, timing method, and repetition counts are unchanged.
All 16 measured runs passed the artifact, ordering and parallel overlap
assertions (8/8 per engine). See [per-run records](final-rows.json) and
[summary](final-summary.json).

| Workload | Original Handoff median | Final Handoff median | Final Comanda median |
|---|---:|---:|---:|
| Fresh isolated HOME (3 runs each) | 1,091 ms | 1,127 ms | 656 ms |
| Reused HOME (5 runs each, warmed) | 1,087 ms | 1,028 ms | 624 ms |

The final warm median was approximately 59 ms lower than the earlier warm
median, but the fresh-home median was higher. Shared cloud hardware, small
sample sizes and unprofiled process/filesystem variance mean this is **not a
proven speed improvement**. Comanda plain-command execution remained faster.
Handoff Chains additionally preserved the original clean Git checkout and
created three accepted integration commits and four durable attempt receipts
per passing run. Comanda's documented configurable worktree and stateful
agent-loop modes are not equivalently measured here. See the original report's
named-worktree probe and recovery caveats.

This is a command-only microbenchmark, not an AI quality, token-cost, or
production-throughput benchmark. The next optimization should be driven by
profiling Git and state I/O without bypassing scope checks, gate evidence or
durable receipt guarantees.

The pinned [Comanda v0.0.263 documentation](https://raw.githubusercontent.com/kris-hansen/comanda/v0.0.263/README.md) describes stateful checkpoints, resume, gates and Git worktrees. This plain-command microbenchmark does not establish a comparative recovery, gate or isolation advantage. A future equivalent interrupted fixture should measure completed predecessor replays, time to accepted result and evidence tied to exact accepted commits.
