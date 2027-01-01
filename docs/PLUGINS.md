# Agent plugin and skill integration

Handoff Chains includes a portable, inspectable skill. Installing it does not install
the CLI, register provider accounts, execute a task, turn on hooks, or grant shell
or agent privileges. Install the CLI from the trusted local source first (README).

## Claude Code

Use the root plugin manifest `.claude-plugin/plugin.json` and local marketplace
`.claude-plugin/marketplace.json`. With Claude Code installed, add the trusted
checkout as a local marketplace using the platform's current
[plugin instructions](https://code.claude.com/docs/en/plugins), then install
`handoff-chains` and invoke its skill (plugin-prefixed
`/handoff-chains:handoff-chains`).

For a project-scoped skill without a marketplace, run from this checkout:

```bash
node tools/install-skill.mjs install claude /path/to/project
node tools/install-skill.mjs status claude /path/to/project
node tools/install-skill.mjs uninstall claude /path/to/project
```

The installer adds only one skill; it never modifies a foreign skill or
`.claude/settings.json`. Restart/reload your agent if needed. See
[Claude Code skills](https://code.claude.com/docs/en/skills).

## ChatGPT Codex

The repo-local marketplace at `.agents/plugins/marketplace.json` points to
`plugins/handoff-chains/`, which contains a skills-only
`.codex-plugin/plugin.json` package. In a supported trusted local checkout,
restart the ChatGPT desktop app, select the local marketplace, and install
the Handoff Chains plugin. It requires a separately installed CLI in the
execution environment and does not use a hosted MCP service.

Alternatively use the project-scoped Agent Skills folder:
```bash
node tools/install-skill.mjs install codex /path/to/project
```
Then invoke the skill using `$handoff-chains` in Codex. For supported
configuration and marketplace setup see
[OpenAI plugin packaging](https://developers.openai.com/plugins/build/plugins).

## OpenCode

```bash
node tools/install-skill.mjs install opencode /path/to/project
```

The installed skill follows the [OpenCode skills format](https://opencode.ai/docs/skills/).
Use it explicitly on a task in a trusted project. Free model availability, usage
limits and pricing are separate from skill installation. The CLI must not switch
to paid models or another account to evade a free quota. The example
`examples/opencode-smoke.yaml` is an opt-in synthetic smoke workflow, not a
guarantee of current hosted availability.

## Integration boundaries and checks

- Plugin installation is local only. No public marketplace listing, hosted MCP,
  provider login, or automatic trigger is created by this release.
- Installer uses a fresh project-relative path, rejects linked paths and foreign
  files, writes only a matching skill, and removes only the exact unchanged copy.
- A v0.1 live Claude/Codex plugin-browse installation could not be exercised in a
  signed-in desktop client; manifests and skill installer are checked locally.
- Keep the existing Handoff context guard independent. It can be installed
  alongside these skills, but must not automatically approve or launch Chains.
