# Real local-model smoke test (no API key)

This tiny example reproduces a real AI-generated patch inside a Handoff Chains run. It exercises the generic `command` agent provider, model-generated structured output, a strict fixture-only validator, a per-step test gate, and an independent downstream test. It is intentionally **not** a general-purpose coding agent and never executes arbitrary model-generated commands.

The example has no dependencies other than Handoff Chains (Node.js 22.13+), Git, Python 3, `curl`, and a local llama.cpp server. Use Linux x86_64 or WSL for the pinned runtime commands below. On macOS, Windows native, or other CPUs, choose the appropriate official release asset and verify its own published digest rather than reusing the x64 Linux hash. No runtime binaries or model weights are included. No signup or API key is required for downloading these public artifacts or running inference locally; CPU, memory, storage and electricity are your own costs.

## 1. Download and verify one runtime and model

Use a new directory outside the example and your project. The tested runtime was llama.cpp build `b13842`, commit `627e27c65` (`1.2.0-dev`), and the tested open-weight model is the official **Qwen2.5-Coder-1.5B-Instruct-GGUF** `Q4_K_M` quantization, Apache-2.0, revision `f86cb2c1fa58255f8052cc32aeede1b7482d4361`. Download size is about 1.12 GB for weights and 25 MB for the CPU runtime; allow extra runtime memory and storage. The tested environment had 9 CPU cores and 9.7 GiB RAM, no GPU.

```sh
mkdir -p "$HOME/handoff-local-runtime"
cd "$HOME/handoff-local-runtime"
curl -fL --max-time 180 https://github.com/ggml-org/llama.cpp/releases/download/b13842/llama-b13842-bin-ubuntu-x64.tar.gz -o llama.tar.gz
curl -fL --max-time 240 https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/f86cb2c1fa58255f8052cc32aeede1b7482d4361/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf -o qwen.gguf
printf '%s  %s\n' \
  77d2cc20229571c4cbd219449eff19c3e3cd19bb414bff5e78327c066fbe22f4 llama.tar.gz \
  cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046 qwen.gguf | sha256sum -c
# Stop if either checksum fails; do not execute an unverified runtime.
mkdir -p runtime
tar xf llama.tar.gz -C runtime --no-same-owner --no-same-permissions
runtime/llama-b13842/llama-server --version
```

Publisher sources: [llama.cpp release](https://github.com/ggml-org/llama.cpp/releases/tag/b13842), [Qwen model card and license](https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/tree/f86cb2c1fa58255f8052cc32aeede1b7482d4361).

## 2. Start a loopback-only server

Leave the following command running in a separate terminal. This example does not enable llama.cpp built-in tools, an agent, remote service binding, credentials or an externally accessible endpoint.

```sh
cd "$HOME/handoff-local-runtime"
runtime/llama-b13842/llama-server \
  --model qwen.gguf --alias qwen-coder-local \
  --host 127.0.0.1 --port 17490 --ctx-size 8192 --parallel 1 \
  --threads 4 --threads-batch 6 --n-gpu-layers 0 --jinja
```

Check readiness from your other terminal:

```sh
curl --noproxy '*' --fail --max-time 5 http://127.0.0.1:17490/health
```

Expected: `{"status":"ok"}`. If port 17490 is busy, do not terminate another user's server; use a different local port and update the trusted fixture adapter endpoint to match. Stop the process with Ctrl-C after the demo. Inference is local; the adapter disables proxies and makes a request only to the loopback server. Do not point it at a third-party service.

## 3. Run the committed synthetic fixture

In the repository where this README and `fixture/` live, install the pinned Handoff Chains dependencies (`npm ci --ignore-scripts` from the project root), then make its `handoff-chains` CLI available on your `PATH` (for development, use `npm link` if appropriate or replace each CLI call below with `node /path/to/handoff-chains/bin/handoff-chains.js`). Run these commands **from this example directory**. All generated state and Git commits go into a fresh temporary directory, not your source repository.

```sh
set -eu
DEMO=$(pwd)
WORK=$(mktemp -d "${TMPDIR:-/tmp}/handoff-local-demo.XXXXXXXX")
printf 'Demo directory: %s\n' "$WORK"
mkdir -p "$WORK/fixture-repo"
cp "$DEMO"/fixture/*.py "$WORK/fixture-repo/"
cp "$DEMO/workflow.yaml" "$WORK/workflow.yaml"
cd "$WORK/fixture-repo"
git init -q
git -c user.name='Local Smoke' -c user.email='smoke@example.invalid' add calc.py check.py safe_local_agent.py
git -c user.name='Local Smoke' -c user.email='smoke@example.invalid' commit -qm 'Intentionally broken arithmetic fixture'
BASE=$(git rev-parse HEAD)
# Prove the original test is red, and distinguish test failure from launch errors.
if python3 -B check.py > "$WORK/red-before.log" 2>&1; then
  echo 'Unexpectedly green baseline'; exit 1
else
  test "$?" -eq 1
  grep -q 'AssertionError' "$WORK/red-before.log"
fi
test -z "$(git status --porcelain)"

handoff-chains validate "$WORK/workflow.yaml" --json
handoff-chains run "$WORK/workflow.yaml" \
  --repo "$WORK/fixture-repo" --home "$WORK/state" \
  --allow-exec --allow-agent --json > "$WORK/run-result.json"

# Assert acceptance and show exactly where the run's logs and receipts live.
python3 - "$WORK/run-result.json" <<'PY'
import json, sys
r = json.load(open(sys.argv[1]))
assert r['status'] == 'complete' and r['attempts'] == 2, r
assert set(r['steps']) == {'implement', 'verify'}
assert all(s['status'] == 'complete' and s['attempts'] == 1 for s in r['steps'].values())
assert r['steps']['implement']['commit'] and r['steps']['verify']['commit'] is None
print('Completed:', r['id'], 'accepted commit:', r['steps']['implement']['commit'])
PY
RUN=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["id"])' "$WORK/run-result.json")
INTEGRATION="$WORK/state/$RUN/integration"
(cd "$INTEGRATION" && python3 -B check.py)
git -C "$INTEGRATION" log -2 --oneline
# Owner's source checkout remains at its original commit and clean tree.
test "$(git -C "$WORK/fixture-repo" rev-parse HEAD)" = "$BASE"
test -z "$(git -C "$WORK/fixture-repo" status --porcelain)"
grep -Fx '    return a - b' "$WORK/fixture-repo/calc.py"
grep -Fx '    return a + b' "$INTEGRATION/calc.py"
cat "$WORK/state/$RUN/logs/implement-1.log"
cat "$WORK/state/$RUN/logs/implement-1-gate-1.log"
cat "$WORK/state/$RUN/logs/verify-1.log"
printf 'Evidence: %s\n' "$WORK"
```

Expected: `PASS 3 arithmetic assertions` in both gate and downstream verification, one accepted integration commit, and an unchanged source checkout. Keep the temporary directory to review the exact run. Use `python3 -B` to avoid writing bytecode caches outside the declared source scope.

## Safety and limitations

- The adapter is trusted, fixture-specific Python: it reads one known `calc.py` file, sends the workflow prompt and fixture code to a local model, constrains the response to JSON, checks the exact allowed AST before writing, and accepts only the known correct `add` implementation. Independent gates run the committed test. **Do not generalize the AST allowlist or execute arbitrary model output.** The generic command provider runs trusted programs; Git scopes are reviewable changeset controls, not an OS sandbox.
- The CLI integration result in `evidence.json` is from a real pinned-core run using the same fixture and prompt (the portable workflow substitutes `python3` for the test machine's absolute Python executable). It does not prove external-provider tool calling, arbitrary code changes or production autonomy.
- Hosted OpenCode’s free catalog was anonymously discoverable, but a live request on the selected free-tier model hit the provider’s usage limit; it was canceled without retrying other accounts or using paid services. Local OpenCode did connect to this Qwen model; however, the model printed a supposed tool call as ordinary text, the file did not change, and exit status was misleadingly 0. This small model is demonstrated only as a controlled patch proposer with independent tests. Model behavior can vary, and a failed gate must not be ignored.
