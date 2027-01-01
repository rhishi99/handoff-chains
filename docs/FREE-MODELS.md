# Free OpenCode model discovery

Handoff Chains can list OpenCode's currently advertised free text models without
a provider account and without executing an inference request.

```bash
handoff-chains doctor --json
handoff-chains models --free --json
handoff-chains models --free --prefer opencode/hy4-flash-free --json
```

The last command refuses the preferred model if it is absent. Without
`--prefer`, the first lexicographically sorted verified ID is selected;
this is a deterministic default, **not** a quality ranking.

How the list is checked:

1. Launch the installed OpenCode binary with a fresh temporary HOME/XDG
   directory, no model credential environment variables, no local project
   configuration, and no login. Query its signed-out model list.
2. Fetch OpenCode's [official public inference model catalog](https://opencode.ai/docs/console/api/models)
   and require zero text input and output price. Unknown or nonzero cache
   prices and unsupported pricing shapes fail closed.
3. Intersect exact provider/model IDs with the signed-out list. If there is
   no match or a probe fails, select nothing. No paid fallback.

`doctor --free --json` includes the same discovery in the diagnostics. The
offline doctor does not contact model providers. These commands do not launch
model inference or change configuration. The engine's runtime requires the
exact workflow model; it does not automatically switch from one model to
another.

**Important:** free-model status is transient. This verifies catalog pricing and
anonymous listing only. It does not guarantee a free-tier request will succeed
or remain free. Use a reviewed, isolated OpenCode configuration when testing
without an account. Run only synthetic input against hosted free models and
review [provider data handling](https://opencode.ai/docs/console/models).
Do not use project secrets, bypass quotas, rotate accounts, or select paid models
without your explicit authorization. An approved workflow's shell commands and
generic command adapter have their own effects; discovery is not a billing
firewall or an OS sandbox.

## Observed results

On 2026-12-30 UTC, installed OpenCode 1.19.6 listed 12 anonymous model IDs,
of which 7 intersected the public zero-price text catalog at the discovery
check. Explicitly preferring `opencode/hy4-flash-free` selected that ID.
An actual hosted request earlier hit the free-tier limit and was canceled.
The local OpenCode/1.5B model trial connected but did not edit the file,
despite CLI success. See [the verified local-model example](../examples/local-model/README.md)
for an actual controlled patch using the generic provider and independent gates.
