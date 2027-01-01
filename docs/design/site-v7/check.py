# One browser per width, all at once. Usage: python check.py
import pathlib,sys
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
u=pathlib.Path(__file__).with_name('index.html').as_uri()
def run(s):
    w,h=s;o=[]
    with sync_playwright() as p:
        b=p.chromium.launch(channel='chrome',args=['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']);g=b.new_page(viewport={'width':w,'height':h});errs=[]
        g.on('pageerror',lambda e:errs.append(str(e)));g.on('console',lambda m:m.type in('error',) and errs.append(m.text[:600]))
        g.goto(u);g.wait_for_timeout(2200);g.screenshot(path=f'h{w}.png')
        o+=['overflow',g.evaluate('document.documentElement.scrollWidth-innerWidth'),'gpu',g.evaluate("(()=>{const c=document.createElement('canvas').getContext('webgl');const x=c.getExtension('WEBGL_debug_renderer_info');return c.getParameter(x.UNMASKED_RENDERER_WEBGL)})()")]
        o+=['fps',g.evaluate("new Promise(r=>{let n=0,s=performance.now();const f=()=>{n++;performance.now()-s>1500?r(Math.round(n/1.5)):requestAnimationFrame(f)};f()})")]
        for i,(x,y) in enumerate([(.62,.7),(.7,.55),(.8,.4),(.9,.3)] if w>900 else [(.3,.85),(.45,.8),(.6,.75),(.75,.7)]):
            g.mouse.move(w*x,h*y,steps=8);g.wait_for_timeout(120);g.screenshot(path=f'm{w}-{i}.png')
        for k in('how','task','night','when','code','start'):
            g.evaluate(f"document.querySelector('#{k}').scrollIntoView({{behavior:'instant'}})");g.mouse.move(w*.3,h*.3);g.mouse.move(w*.7,h*.1,steps=8);g.wait_for_timeout(250);g.screenshot(path=f'{k}{w}.png')
        g.evaluate("const t=document.querySelector('#time');t.value=250;t.dispatchEvent(new Event('input'))");o+=['scrub',g.inner_text('#clock'),g.inner_text('#play')]
        g.click('#play');g.wait_for_timeout(500);g.click('#play');o+=['played',g.inner_text('#clock')]
        g.click('#copy');g.wait_for_timeout(200);o.append(g.inner_text('#copy'))
        g.click('footer .pause');o.append(g.inner_text('footer .pause'));g.screenshot(path=f'end{w}.png')
        g.evaluate("scrollTo({top:0,behavior:'instant'})");g.wait_for_timeout(200);g.screenshot(path=f'full{w}.png',full_page=True);b.close()
    return w,o,errs
with ThreadPoolExecutor(3) as e:
    for r in e.map(run,((1280,860),(390,844),(768,900))):print(*r)
