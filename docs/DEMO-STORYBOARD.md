This is a record of the earlier 0.1 site and demo.

# Demo plan — Handoff Chains

**Target:** 24–35 seconds, 16:9, silent, captions and actual CLI output. No music or voiceover. Use a disposable example project with fake data.

The supplied concept film illustrates the workflow using synthetic frames. It is **not** a real run recording. Do not change that label until a genuine run has been captured.

## Suggested real-run storyboard

| Time | Visual | On-screen caption |
| --- | --- | --- |
| 0–3 s | Original Handoff Chains mark and headline | One task. One checkpoint. |
| 3–7 s | Open a checked-in demonstration task definition | Start with a small chain. |
| 7–12 s | Execute the verified CLI invocation in a disposable project | Run a task and record what happened. |
| 12–18 s | Show a real failing task/check and its actual recorded failure | A failed step is evidence, not success. |
| 18–24 s | Show real recovery or status inspection; if recovery is not implemented show blocked state only | Inspect the next step. |
| 24–29 s | Show the actual resulting status/report and independent test evidence | Review the result before release. |
| 29–32 s | End card, verified project link | Handoff Chains. |

## Capture and verification

- Run the real command only after the implementation and an isolated example are ready.
- Record the actual version, command, exit status, and log outputs. No typed imitation of CLI output in a purported recording.
- Use fictional paths and no account details, secrets, or private prompts.
- Keep captions legible on a phone. Limit terminal text to decisive lines, not a firehose.
- If a behavior is missing, replace that scene with a demonstrated supported feature. Do not claim autonomous review, recovery, parallelism, or agent compatibility from a mock.
- Save 1920×1080 or 1280×720 H.264 MP4, no audio stream, with a separate poster PNG if needed. Verify the clip plays and ends cleanly.

## Second film: Real test evidence, edited recap

The 28-second `site/assets/verified-demo.mp4` is a separate silent edited recap of actual source evidence, not a live screen recording, and not an illustrative run. It uses sanitized `site/assets/verified-demo-evidence.json` extracted from the real run artifact names and actual Git state. The source was commit 5a83cd87d2cd6504977f344ec79ec449595c0883; run identifier verified-local-qwen-fix-myamlm37-2ceb6ade. The run status was complete, attempts 2, activeMs 2487, accepted integration commit a0aebb169dae7dc58c542619f8ae440d34d1e4a2. The source checkout stayed untouched. No performance claim is made: activeMs is an observed field, not an end-to-end benchmark.

- 0–4s: source identity and limits.
- 4–9s: actual failing synthetic addition fixture and red-test error.
- 9–15s: actual parsed Qwen local response, validated replacement, usage.
- 15–21s: exact log lines for implement gate and dependent verification.
- 21–28s: exact recorded run ID, status, attempts, activeMs, and accepted Git commit.

Re-render from the sanitized JSON using Pillow, DejaVu fonts and FFmpeg: `python docs/render-verified-demo.py`. No CLI, model, provider, or network is invoked by the renderer.
