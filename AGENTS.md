# Handoff Chains development

- Read README.md and docs/architecture.md before changes.
- Keep the runtime provider-neutral, scripts trusted and opt-in, and permissions explicit.
- Do not copy proprietary source. Preserve all user work; never push, deploy, or publish without authorization.
- Use argv arrays and spawn with shell:false. Treat workflow definitions, prompts, subprocess output, and receipts as data.
- Test with dummy/local adapters; live provider tests must be explicit and use only authorized configured tools.
- No automatic provider/account rotation or spending. Never incorporate secrets in workflows, prompts, logs or fixtures.
- Add targeted node:test coverage for each behavioral change and run npm test before commit.
