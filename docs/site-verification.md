This is a record of the earlier 0.1 site and demo.

# Verification record

- Parsed the site HTML. All local src, href, poster and fragment URLs resolve. IDs are unique; there is one H1; the page declares language.
- Parsed the two SVGs plus the site's logo copy as XML. Both logo files are byte-identical.
- Verified controls, reduced-motion and dark/mobile responsive CSS declarations.
- Calculated WCAG sRGB contrast for major text and accent pairs: dark ink on mist 13.85:1, muted copy on mist 5.90:1, dark-teal on mist 7.32:1, mint on navy 10.55:1, amber on navy 9.49:1, bright text on navy 14.75:1, soft text on navy 11.35:1.
- Decoded the full demo using FFmpeg with no errors and confirmed via FFprobe: H.264, 1280x720, 24.000 seconds, one video stream and no audio.
- Viewed the opening poster and a decoded frame from the failure scene; labels are readable and the illustration disclaimer is visible.
- **Not verified:** actual rendered desktop/mobile screenshots and keyboard behavior. Local Chromium's wrapper cannot find its browser executable, and the managed browser does not allow file URLs. The Playwright test is provided for a later environment with a real local Chromium binary. The conceptual video was generated from original drawing code, not CLI execution. No website or release was published.

## v0.1 source-preview refresh

- Both HTML pages parse. All local src, href, poster and cross-page fragment targets resolve. Unique IDs, single H1, language declarations and preview noindex in both.
- Open Graph and Twitter metadata fields present. Both image refs point to the existing original 1200 × 630 PNG; inspected raster visually. JSON-LD parses as SoftwareSourceCode version 0.1.0.
- Four SVG files parse; source example matches the repository's actual quickstart YAML byte-for-byte. The sanitized evidence JSON parses and distinguishes observed status from illustration.
- GitHub Pages .nojekyll present. Temporary robots.txt disallows indexing. No guessed canonical or sitemap. Social paths are relative until publication; convert to absolute confirmed URLs at launch.
- Full demo still decodes; FFprobe: one H.264 video stream, 1280 × 720, 24.000 seconds, no audio.
- Browser limitation unchanged. No browser security policy bypass, no deployment or publication. The proof page and website were checked structurally, not in live desktop/mobile rendering.

## Second demo verification

- Independently parsed the QA final-local-model run.json, actual model log, exact two gate/verify logs, receipts, red test log, original fixture and integration Git trees. Original checkout clean and unchanged; accepted integration HEAD confirmed. Sanitized selected fields into site/assets/verified-demo-evidence.json with no private workspace paths or raw unrelated logs.
- Recap has a persistent “REAL TEST EVIDENCE — Edited recap, not live screen recording” banner. Opening, model-response, checks and result frames inspected. No simulated terminal output; the model code is labeled parsed value and check lines are exact.
- FFmpeg fully decoded video with no errors; FFprobe confirmed one H.264 video stream, 1280 × 720, 28 seconds, no audio. Proof page media and evidence links resolve.
- Source commit, run ID, tokens, two exact check outputs and accepted integration commit checked against source artifacts. The recorded activeMs is not a benchmark.

Additional root validation: a Playwright browser install was attempted using the official
download URL but the download returned HTTP 403. The managed browser could not connect
to a local loopback preview. Desktop/mobile rendering was therefore not claimed.
