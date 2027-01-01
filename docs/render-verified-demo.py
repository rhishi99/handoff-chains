#!/usr/bin/env python3
"""Render a silent edited recap of one documented run from sanitized evidence.

Requires Pillow and FFmpeg. No live CLI, AI provider, or network invocation.
"""
import json
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
E = json.loads((ROOT / "site/assets/verified-demo-evidence.json").read_text())
W,H,FPS,DURATION=1280,720,20,28
P={"bg":"#10222b","panel":"#132c35","line":"#37535d","mint":"#65e5c4","amber":"#f6bb60","white":"#eef8f3","soft":"#afc6c9","red":"#ff9c86"}
FONT=Path("/usr/share/fonts/truetype/dejavu")
cache={}
def f(size,bold=False,mono=False):
    k=(size,bold,mono)
    if k not in cache:
        name="DejaVuSansMono" if mono else "DejaVuSans"
        cache[k]=ImageFont.truetype(str(FONT/(name+("-Bold" if bold else "")+".ttf")),size)
    return cache[k]
def tx(d,x,y,s,z=20,c=None,b=False,m=False,a="lt"):
    d.text((x,y),s,font=f(z,b,m),fill=c or P["white"],anchor=a)
def rr(d,box,fill,outline=None,width=1,r=12):
    d.rounded_rectangle(box,radius=r,fill=fill,outline=outline,width=width)
def mark(d,x,y,scale=1):
    v=lambda a:int(a*scale); p=lambda a,b:(x+v(a),y+v(b))
    rr(d,(x,y,x+v(64),y+v(64)),P["panel"],P["line"],1,v(14))
    d.line([p(17,20),p(36,20),p(36,44),p(47,44)],fill=P["mint"],width=max(2,v(3)))
    for a,b,c in [(10,13,P["mint"]),(29,26,P["amber"]),(43,37,P["mint"])]:
        rr(d,(*p(a,b),*p(a+14,b+14)),P["panel"] if c==P["amber"] else c,c,max(1,v(2)),v(3))
        d.line([p(a+4,b+7),p(a+6,b+9),p(a+10,b+4)],fill=c if c==P["amber"] else P["bg"],width=max(1,v(2)))
def base(t):
    im=Image.new("RGB",(W,H),P["bg"]);d=ImageDraw.Draw(im)
    for x in range(0,W,48):d.line((x,0,x,H),fill="#17313b")
    for y in range(0,H,48):d.line((0,y,W,y),fill="#17313b")
    mark(d,52,33,.66)
    tx(d,110,44,"handoff chains",23,b=True)
    rr(d,(771,30,1228,82),P["panel"],P["line"],r=8)
    tx(d,999,44,"REAL TEST EVIDENCE",14,P["mint"],True,True,"mt")
    tx(d,999,65,"Edited recap, not live screen recording",13,P["soft"],False,False,"mm")
    d.line((52,106,1228,106),fill=P["line"],width=1)
    d.line((52,662,1228,662),fill=P["line"],width=1)
    tx(d,52,680,"SOURCE / SANITIZED RUN ARTIFACTS",14,P["soft"],False,True)
    tx(d,1228,680,f"{min(DURATION,int(t)+1):02d} / {DURATION:02d} SEC",14,P["soft"],False,True,"rt")
    d.rectangle((0,H-5,int(W*t/DURATION),H),fill=P["mint"])
    return im,d
def heading(d,k,title,sub):
    tx(d,60,132,k,16,P["mint"],True,True)
    tx(d,60,170,title,51,b=True)
    tx(d,64,242,sub,22,P["soft"])
def card(d,x,y,w,h,label,col=None):
    rr(d,(x,y,x+w,y+h),P["panel"],col or P["line"],2,12)
    tx(d,x+24,y+20,label,15,col or P["soft"],True,True)
def frame(t):
    im,d=base(t)
    if t<4:
        tx(d,58,136,"V0.1 / LOCAL MODEL SMOKE TEST",16,P["mint"],True,True)
        tx(d,58,207,"A real fix.",82,b=True)
        tx(d,58,308,"Two verified checks.",68,P["mint"],True)
        tx(d,62,422,"Synthetic Python fixture · Local CPU inference",25,P["soft"])
        tx(d,62,466,"No signup or API key for this tested local inference.",20,P["soft"])
        rr(d,(60,522,1220,603),P["panel"],P["line"],2)
        tx(d,82,541,"SOURCE COMMIT",14,P["soft"],True,True)
        tx(d,82,574,E["source_commit"],21,P["white"],True,True)
    elif t<9:
        heading(d,"01 / RED TEST","Start with a real failure.","Observed source fixture before the run.")
        card(d,60,303,745,291,"FIXTURE / calc.py",P["red"])
        before=E["fixture"]["before"].splitlines()
        tx(d,89,383,before[0],29,P["white"],True,True)
        tx(d,89,438,before[1],30,P["red"],True,True)
        card(d,829,303,391,291,"RED TEST / red-before.log",P["red"])
        tx(d,855,389,E["fixture"]["red_check"],28,P["red"],True,True)
        tx(d,855,443,"Addition assertion failed.",20,P["soft"])
        tx(d,855,485,"Observed failure excerpt.",17,P["soft"])
    elif t<15:
        heading(d,"02 / LOCAL MODEL","The model returned a patch.","Actual response parsed by the fixture-only validator.")
        card(d,60,300,780,303,"RESPONSE / logs/implement-1.log",P["mint"])
        tx(d,86,358,"replacement (parsed value)",22,P["soft"],True,True)
        replacement=E["model"]["raw_response"]["replacement"].splitlines()
        tx(d,86,405,replacement[0],29,P["white"],True,True)
        if t>10.4:
            tx(d,86,458,replacement[1],29,P["mint"],True,True)
            tx(d,86,522,"JSON AST validated · calc.py edited",19,P["mint"],True)
        card(d,856,300,364,303,"MODEL / ACTUAL USAGE")
        tx(d,880,357,E["model"]["name"],20,P["white"],True,True)
        tx(d,880,413,f'{E["model"]["prompt_tokens"]} prompt tokens',20,P["soft"],False,True)
        tx(d,880,454,f'{E["model"]["completion_tokens"]} completion tokens',20,P["soft"],False,True)
        tx(d,880,526,"Local llama.cpp · CPU",19,P["mint"],True)
    elif t<21:
        heading(d,"03 / CHECKS","Both checks passed.","Exact output lines from the recorded gate and dependent step.")
        card(d,60,300,1160,129,"01  IMPLEMENT GATE / logs/implement-1-gate-1.log",P["mint"])
        tx(d,88,365,E["checks"][0]["output"],30,P["mint"],True,True)
        card(d,60,447,1160,129,"02  DEPENDENT VERIFY / logs/verify-1.log",P["mint"] if t>17 else P["line"])
        if t>17:tx(d,88,512,E["checks"][1]["output"],30,P["mint"],True,True)
        else:tx(d,88,512,"Dependent check shown next.",22,P["soft"])
        tx(d,61,609,"Both recorded exit codes: 0.",19,P["soft"])
    else:
        heading(d,"04 / RECORDED RESULT","Complete. Source unchanged.","Actual recorded run status, not a performance benchmark.")
        rr(d,(60,292,1220,607),P["panel"],P["mint"],2)
        tx(d,84,313,"RUN ID / run.json",14,P["soft"],True,True)
        tx(d,84,345,E["run_id"],21,P["white"],True,True)
        tx(d,84,388,f'status: {E["status"]}   attempts: {E["attempts"]}   activeMs: {E["activeMs"]}',23,P["mint"],True,True)
        tx(d,84,438,"ACCEPTED INTEGRATION COMMIT",14,P["soft"],True,True)
        tx(d,84,469,E["accepted_integration_commit"],21,P["white"],True,True)
        tx(d,84,523,"Original checkout clean and unchanged.",23,P["mint"],True)
        tx(d,84,564,"activeMs is this run's recorded field; it excludes setup and is not a benchmark.",17,P["soft"])
    return im
def main():
    out=ROOT/"site/assets/verified-demo.mp4"
    cmd=["ffmpeg","-hide_banner","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-framerate",str(FPS),"-i","-","-an","-c:v","libx264","-crf","20","-preset","veryfast","-pix_fmt","yuv420p","-movflags","+faststart",str(out)]
    p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    for i in range(FPS*DURATION):p.stdin.write(frame(i/FPS).tobytes())
    p.stdin.close()
    if p.wait():raise SystemExit("ffmpeg failed")
    frame(1.5).save(ROOT/"site/assets/verified-demo-poster.png")
    print(out)
if __name__=="__main__":main()
