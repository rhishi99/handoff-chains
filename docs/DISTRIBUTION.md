# Distribution and release checklist

This repository is public under the MIT license. It is not published on npm,
and it is not a marketplace plugin, deployed GitHub Pages site, or hosted service.

## Build and check locally

```bash
npm ci --ignore-scripts
npm test
npm run verify:package
npm pack --ignore-scripts
npm install -g ./handoff-chains-0.2.0.tgz
handoff-chains doctor --json
```

You can avoid global installation by running `npm run start -- <command>`.
Verify the tarball's content, license and package metadata before release. Never
bundle model weights, runtime binaries, private prompts, repository credentials,
local run-state, or unreviewed logs.

## GitHub Pages

The `site/` folder runs without a framework/build process. Open it locally or
serve it in a trusted environment. It contains noindex/nofollow metadata and a
restrictive robots.txt; no canonical URL or published URL is set before deployment.

The manual GitHub Pages workflow does **not** run on push. Only an explicit
`PUBLISH-SITE` input on `main` prepares a separate output copy, injects exact
GitHub Pages absolute canonical and share-image URLs, writes sitemap and robots
rules, and deploys. The site is not deployed.

See [official GitHub Pages workflow guidance](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
The workflow and pinned action references were prepared, not executed on GitHub.

For search and social sharing, verify the live canonical links, sitemap, title,
descriptions, social-preview image and accessibility after authorized deployment.
Upload the original social-preview PNG in GitHub repo settings if desired. No
rankings or search indexing are guaranteed.

## Plugin release

See [PLUGINS](PLUGINS.md). Test the skill in a trusted repository with the
intended Claude Code, Codex and OpenCode versions and explicit model permissions.
Manifest packages and the local skill installer do not authorize publishing to
a plugin directory. Marketplace and npm publication are separate owner decisions.

## Before calling it a release

- Confirm repository name, rights, contact and license; no private upstream code.
- Pass full local tests and fresh package verification; record exact commit.
- Review CI outcomes on target platforms; label gaps honestly.
- Check screenshots, demonstration evidence and plugin metadata.
- Use measured, comparable benchmarks; do not claim speed or quality wins without proof.
