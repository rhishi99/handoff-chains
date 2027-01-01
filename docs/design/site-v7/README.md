Design source of the site. Edit page.html or flow.cjs, run `node build.cjs`, then `python check.py`.
The build also writes how-it-works.svg, which is copied to assets/ for the README. The site is built from index.html: run `node tools/build-site.mjs`, which writes site/index.html. Then `python tools/check-site.py` checks both built pages in Chrome.
