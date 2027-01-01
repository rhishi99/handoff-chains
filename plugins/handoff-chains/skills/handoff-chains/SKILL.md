---
name: handoff-chains
description: Turn a backlog into a chain of small coding tasks and run it with Handoff Chains. Use when the user wants to define or triage a backlog, write briefs, run planned work task by task or as parallel chains, or check on a running chain. Also covers the older YAML workflows.
---
# Handoff Chains

You plan with the user. The chain does the work in fresh sessions. Do not do the chain's tasks yourself in this session.

## 1. Define and triage

1. Read the repository's instructions and only the code needed to judge each item.
2. For each backlog item decide: **do** (clear and testable), **ask** (needs a product decision), or **drop** (already done or not worth it). Check the code before you call something missing.
3. Show the user a short table: item, decision, route, order. Ask the open questions now, because nobody can answer during a run. Wait for the user's yes.

## 2. Write the briefs

`handoff-chains init chains/<name>` creates the folder. Write one numbered file per task:

```md
Commit: feat(search): filter by price
Allowed: ^(src/search|test/search)
Route: code
Tests: test/search/filter.test.js

Let shoppers set a maximum price. Include items at exactly that price.
Done when: the filter works together with the category filter, and an empty field shows everything.
```

- One result per brief, small enough for one session. Name the files, the expected behaviour and the edge cases.
- `Route: code` for logic, `Route: ui` for screens and styling, `Route: light` for small edits. Use `Model:` only for an exception.
- `Tests:` needs a matching entry under `tests` in `chain.yaml`. Name only the tests that prove this task.
- Every brief is reviewed and must add or change a test, except with `Route: light`. Use `Review: no` where a mistake is cheap. Keep the review for money, login, permissions, data changes, or anything hard to undo.
- Put the full test suite and the build in `final`, so they run once. Keep `checks` short.
- Tasks that build on each other go in one folder, in order. Independent parts of the code can go in separate folders and run at the same time. They share the usage limit, so start with two.

## 3. Start

1. Run `handoff-chains check <folder>` and fix every `BAD` line.
2. Check `base`, `branch` and `push` in `chain.yaml` with the user. `push` sends work to a remote.
3. Sessions run with permission checks off and this is not a sandbox. Start only after the user agrees: `handoff-chains run <folder> --allow-agent --detach`, with `--until 08:00` if it must stop by a time.

## 4. Check the result

Read `handoff-chains status <folder>` and `logs/REPORT.md` in that folder. Report what landed, what is parked and why, and the result of `final`. Compare the landed work with what the user asked for, and run the app if you can. Write new briefs for the gaps. Do not merge, push or deploy without the user's yes. Never print API keys or whole logs.

If the `handoff-chains` command is missing, point to the install steps in the README. It is not on npm.

## Older YAML workflows

For a workflow file with steps, dependencies and approvals, use `validate`, `plan`, `run <file> --allow-exec` (and `--allow-agent` for agent steps), `status`, `report`, `approve` and `resume`. Ask the user for every approval. See `docs/workflows.md` in the Handoff Chains repository.
