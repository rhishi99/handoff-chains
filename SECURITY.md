# Security policy

## What it does not protect against

Handoff Chains executes **trusted** chains and YAML/JSON workflows with explicitly
authorized subprocesses and agents. Git worktrees, scopes, receipts, timeout handling and
approval records are acceptance/recovery controls; they do not provide an
operating-system or network sandbox. Do not run workflow files supplied by
untrusted parties, do not supply secrets to a model, and apply the host's
least-privilege permissions/sandbox policies.

The engine never deploys automatically, and only pushes when `push` is set in
`chain.yaml`. A shell command or external agent has its own effects; the user is
responsible for its authorization.

## Report issues responsibly

For a security vulnerability, use GitHub's private vulnerability reporting if it
is enabled. Include a minimal synthetic reproduction, affected version, expected
behavior and impact.
Do not publish credentials, private code, real exploit targets or unredacted
logs in a public issue. No staffed SLA is promised for this project.

For ordinary bugs, use the bug-report template. Linux and Windows development checks have passed with documented platform-specific skips. macOS and remote CI are unverified. Windows timeout/stop cleanup is best effort; it does not contain detached descendants or normal leader exit.
