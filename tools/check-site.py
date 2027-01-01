#!/usr/bin/env python3
"""Check the built site in a browser: python tools/check-site.py

Serves site/ on a free local port and opens both pages in Chrome at three widths, one browser per width,
all at once. Exits with 1 on any problem. Needs Python Playwright and an installed Chrome.
"""
import functools
import pathlib
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright

SITE = pathlib.Path(__file__).resolve().parent.parent / 'site'
SIZES = ((1280, 860), (768, 900), (390, 844))
PAGES = ('index.html', 'proof.html')
MODES = {'script': {}, 'noscript': {'java_script_enabled': False}, 'still': {'reduced_motion': 'reduce'}}
GPU = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] if sys.platform == 'win32' else []
# Record the copied text in the page, so the check leaves your clipboard alone.
CLIPBOARD = "Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.copied=t}}})"
# body has overflow-x:clip, so scrollWidth alone misses content that is cut off at the side.
OVERFLOW = """() => {
 const wide = document.documentElement.clientWidth, found = [];
 if (document.documentElement.scrollWidth > wide) found.push('the page scrolls sideways');
 for (const el of document.body.querySelectorAll('*')) {
  if (el.tagName === 'CANVAS' || el.parentElement.closest('svg')) continue;
  const box = el.getBoundingClientRect();
  if (!box.width || box.right <= 0 || (box.right <= wide + 1 && box.left >= -1)) continue;
  let up = el.parentElement;
  while (up !== document.body && getComputedStyle(up).overflowX === 'visible') up = up.parentElement;
  if (up === document.body) found.push(`<${el.tagName.toLowerCase()}> "${el.textContent.trim().slice(0, 40)}" is cut off at the side`);
 }
 return found.slice(0, 5);
}"""


class Server(ThreadingHTTPServer):
    request_queue_size = 64  # three browsers connect at once; the default of 5 refuses some of them


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def broken_links(page, base):
    for href in page.eval_on_selector_all('a[href]', 'all => all.map(a => a.href)'):
        if not href.startswith(base):
            continue
        parts = urlsplit(href)
        name = unquote(parts.path).lstrip('/') or 'index.html'
        target = SITE / name
        if not target.is_file():
            yield f'link to missing file {name}'
        elif parts.fragment and f'id="{parts.fragment}"' not in target.read_text(encoding='utf-8'):
            yield f'link to missing #{parts.fragment} in {name}'


def buttons(page, still):
    """Try play, slider, copy and pause on index.html."""
    clock, play = page.locator('#clock'), page.locator('#play')
    labels = lambda: page.locator('.pause').all_inner_texts()
    resting, moving = 'Play motion', 'Pause motion'
    if still:
        page.locator('#rows').scroll_into_view_if_needed()
        page.wait_for_timeout(500)
        if clock.inner_text() != '06:40':
            yield 'the night plays by itself with reduced motion'
    before = page.inner_text('#say')
    page.locator('#time').fill('250')
    if clock.inner_text() != '03:10' or page.inner_text('#say') == before:
        yield 'the slider does not move the night'
    play.click()
    page.wait_for_timeout(600)
    if play.inner_text() != 'Pause' or clock.inner_text() == '03:10':
        yield 'the play button does not play'
    play.click()
    stopped_at = clock.inner_text()
    page.wait_for_timeout(300)
    if play.inner_text() == 'Pause' or clock.inner_text() != stopped_at:
        yield 'the play button does not stop'
    page.click('#copy')
    page.wait_for_timeout(100)
    if page.inner_text('#copy') != 'Copied' or page.evaluate('window.copied') != page.text_content('#cmd'):
        yield 'the copy button does not copy the commands'
    start = resting if still else moving
    if labels() != [start, start]:
        yield f'the pause buttons do not start as "{start}"'
    for button in page.locator('.pause').all():
        for label in ((moving, resting) if still else (resting, moving)):
            button.click()
            stopped = page.evaluate("document.documentElement.classList.contains('stopped')")
            if labels() != [label, label] or stopped != (label == resting):
                yield 'a pause button does not work'


def without_script(page):
    for control in page.locator('button, input').all():
        if control.is_visible():
            yield f'without JavaScript a control that does nothing is shown: {control.evaluate("e => e.outerHTML")[:60]}'
    if page.locator('.row em').all_inner_texts().count('') or not page.inner_text('#say'):
        yield 'without JavaScript the example night is empty'


def shots(page, name, out, prefix):
    page.screenshot(path=out / f'{prefix}-top.png')
    if name == 'index.html':
        for part, selector in (('table', '#when .cmp'), ('start', '#start')):
            page.locator(selector).scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            page.locator(selector).screenshot(path=out / f'{prefix}-{part}.png')
        page.evaluate("scrollTo({top:0,behavior:'instant'})")
    page.screenshot(path=out / f'{prefix}-full.png', full_page=True)


def visit(browser, base, out, size, mode, name):
    problems = []
    context = browser.new_context(viewport={'width': size[0], 'height': size[1]}, **MODES[mode])
    context.set_default_timeout(10000)
    context.add_init_script(CLIPBOARD)

    def route(request_route):
        url = request_route.request.url
        if url.startswith(base):
            request_route.continue_()
        else:
            problems.append(f'outside request {url}')
            request_route.abort()

    context.route('**/*', route)
    page = context.new_page()
    page.on('pageerror', lambda error: problems.append(f'script error: {error}'))
    page.on('console', lambda message: message.type == 'error' and problems.append(f'console error: {message.text[:300]}'))
    page.on('requestfailed', lambda request: problems.append(f'failed request {request.url}'))
    page.on('response', lambda response: response.status >= 400 and problems.append(f'{response.status} for {response.url}'))
    try:
        page.goto(base + name, timeout=30000)  # the first load is slow while three browsers start WebGL
        page.evaluate('document.fonts.ready.then(() => 1)')
        page.wait_for_timeout(800)
        problems += page.evaluate(OVERFLOW)
        problems += broken_links(page, base)
        shots(page, name, out, f'{name.removesuffix(".html")}-{size[0]}-{mode}')
        if name == 'index.html':
            problems += without_script(page) if mode == 'noscript' else buttons(page, mode == 'still')
    except Exception as error:
        problems.append(f'check stopped: {str(error).splitlines()[0]}')
    found = [f'{size[0]}px {mode} {name}: {problem}' for problem in dict.fromkeys(problems)]
    context.close()
    return found


def width(size, base, out):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', args=GPU)
        found = [line for mode in MODES for name in PAGES for line in visit(browser, base, out, size, mode, name)]
        browser.close()
    return found


def main():
    started = time.monotonic()
    out = pathlib.Path(tempfile.mkdtemp(prefix='hc-check-site-'))
    server = Server(('127.0.0.1', 0), functools.partial(Quiet, directory=str(SITE)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_port}/'
    try:
        with ThreadPoolExecutor(len(SIZES)) as pool:
            problems = [line for found in pool.map(lambda size: width(size, base, out), SIZES) for line in found]
    finally:
        server.shutdown()
    for line in problems:
        print(line)
    print(f'screenshots: {out}')
    print(f'{len(problems)} problem(s) in {time.monotonic() - started:.0f} s')
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
