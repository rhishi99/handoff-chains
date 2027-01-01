#!/usr/bin/env python3
"""Render an original silent concept animation; does not invoke the CLI."""
import math
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
W, H, FPS, SECONDS = 1280, 720, 20, 24
P = dict(bg="#10222b", panel="#132c35", line="#37535d", mint="#65e5c4",
         amber="#f6bb60", white="#eef8f3", soft="#afc6c9", dim="#7a969c", red="#ff9c86")
FONT = Path("/usr/share/fonts/truetype/dejavu")
def font(size, bold=False, mono=False):
    name = "DejaVuSansMono" if mono else "DejaVuSans"
    return ImageFont.truetype(str(FONT / (name + ("-Bold" if bold else "") + ".ttf")), size)
f = {(z,b,m):font(z,b,m) for z in [13,14,15,16,17,18,20,21,23,24,28,30,35,40,48,54,64,72,82] for b in [False,True] for m in [False,True]}
def text(d,x,y,s,size=20,color=None,bold=False,mono=False,anchor="lt"):
    d.text((x,y),s,font=f[size,bold,mono],fill=color or P["white"],anchor=anchor)
def rr(d,box,fill,outline=None,width=1,r=12):
    d.rounded_rectangle(box,radius=r,fill=fill,outline=outline,width=width)
def mark(d,x,y,scale=1):
    v=lambda a: int(a*scale)
    xy=lambda a,b:(x+v(a),y+v(b))
    rr(d,(x,y,x+v(64),y+v(64)),P["panel"],P["line"],1,v(14))
    d.line([xy(17,20),xy(36,20),xy(36,44),xy(47,44)],fill=P["mint"],width=max(2,v(3)))
    for a,b,col in [(10,13,P["mint"]),(29,26,P["amber"]),(43,37,P["mint"])]:
        rr(d,(*xy(a,b),*xy(a+14,b+14)),P["panel"] if col==P["amber"] else col,col,max(1,v(2)),v(3))
        c=col if col==P["amber"] else P["bg"]
        d.line([xy(a+4,b+7),xy(a+6,b+9),xy(a+10,b+4)],fill=c,width=max(1,v(2)))
def base(t):
    im=Image.new("RGB",(W,H),P["bg"])
    d=ImageDraw.Draw(im)
    for n in range(0,W,48):d.line((n,0,n,H),fill="#17313b")
    for n in range(0,H,48):d.line((0,n,W,n),fill="#17313b")
    mark(d,52,36,0.65)
    text(d,108,45,"handoff chains",23,bold=True)
    rr(d,(854,37,1226,79),P["panel"],P["line"],r=7)
    text(d,1040,58,"ILLUSTRATIVE • NOT A RUN CAPTURE",14,P["soft"],True,True,"mm")
    d.line((52,106,1226,106),fill=P["line"],width=1)
    d.line((52,660,1226,660),fill=P["line"],width=1)
    text(d,52,681,"PROJECT PREVIEW / GRAPHICAL EXAMPLE",14,P["soft"],mono=True)
    text(d,1226,681,f"{min(24,int(t)+1):02d} / 24 SEC",14,P["soft"],mono=True,anchor="rt")
    d.rectangle((0,H-5,int(W*t/SECONDS),H),fill=P["mint"])
    return im,d
def heading(d,n,h,sub):
    text(d,58,132,n,16,P["mint"],True,True)
    text(d,58,170,h,54,bold=True)
    text(d,61,248,sub,24,P["soft"])
def task(d,x,y,w,n,label,note,state):
    col={"DONE":P["mint"],"CHECK":P["mint"],"GATE":P["amber"],"FAIL":P["red"],"WAIT":P["dim"],"RECORDED":P["mint"],"RUN":P["amber"]}[state]
    rr(d,(x,y,x+w,y+86),P["panel"],col if state in ("GATE","FAIL","RUN") else P["line"],2,r=12)
    rr(d,(x+16,y+19,x+65,y+66),P["bg"],col,2,r=8)
    text(d,x+40,y+42,n,20,col,True,True,"mm")
    text(d,x+82,y+16,label,24,bold=True)
    text(d,x+82,y+48,note,17,P["soft"])
    text(d,x+w-20,y+23,state,16,col,True,True,"rt")
def frame(t):
    im,d=base(t)
    if t<4:
        text(d,58,140,"A TASK-CHAIN PROJECT / CONCEPT",16,P["mint"],True,True)
        text(d,58,211,"One task.",82,bold=True)
        text(d,58,315,"One checkpoint.",82,P["mint"],bold=True)
        text(d,64,449,"Make the path from plan to review visible.",28,P["soft"])
        # Draw the three nodes as a progressively traced graph.
        d.line((81,555,1190,555),fill=P["line"],width=4)
        d.line((81,555,81+int(1109*min(1,t/3.1)),555),fill=P["mint"],width=4)
        for i,(cx,l) in enumerate([(169,"TASK"),(491,"CHECK"),(813,"REVIEW"),(1111,"RECORD")]):
            rr(d,(cx-90,526,cx+90,584),P["panel"],P["amber"] if i==2 else P["mint"],2,9)
            text(d,cx,555,l,18,P["amber"] if i==2 else P["mint"],True,True,"mm")
    elif t<10:
        heading(d,"01 / DEFINE","Start with small tasks.","Give each stage its own purpose and acceptance evidence.")
        task(d,60,312,1160,"01","Prepare","Define a narrowly scoped change.","DONE" if t>5.2 else "RUN")
        task(d,60,410,1160,"02","Implement","Candidate change and targeted checks.","CHECK" if t>7.4 else ("RUN" if t>5.2 else "WAIT"))
        task(d,60,508,1160,"03","Review","Keep a decision boundary.","GATE" if t>8.4 else "WAIT")
    elif t<16:
        heading(d,"02 / CHECK","Keep failure visible.","A check that fails should not turn into a success message.")
        rr(d,(60,312,808,602),P["panel"],P["line"],2)
        text(d,85,332,"EVIDENCE / EXAMPLE ONLY",16,P["soft"],True,True)
        for i,(line,col) in enumerate([
            ("task: implement",P["white"]),
            ("check: regression suite",P["white"]),
            ("result: failed acceptance check",P["red"]),
            ("next: inspect or retry",P["amber"]),
        ]):
            if t>=10.2+i*.75:text(d,86,384+i*49,line,24,col,True,True)
        rr(d,(834,312,1220,602),P["panel"],P["amber"],2)
        text(d,860,344,"REVIEW GATE",16,P["amber"],True,True)
        text(d,860,405,"Blocked",40,bold=True)
        text(d,860,468,"Record what failed.",21,P["soft"])
        text(d,860,510,"Keep the next step",21,P["soft"])
        text(d,860,539,"explicit.",21,P["soft"])
    elif t<21:
        heading(d,"03 / RECORD","Review the evidence.","Separate checks, task status and release decisions.")
        task(d,60,312,1160,"01","Record result","Task evidence kept for review.","RECORDED")
        task(d,60,410,1160,"02","Inspect changes","Review is its own decision.","GATE")
        task(d,60,508,1160,"03","Publish","External release remains a human decision.","WAIT")
    else:
        mark(d,60,152,1.7)
        text(d,199,174,"handoff chains",48,bold=True)
        text(d,60,324,"One task.",72,bold=True)
        text(d,60,416,"One checkpoint.",72,P["mint"],bold=True)
        text(d,64,554,"Project preview • Verify actual commands before release.",23,P["soft"])
    return im

def main():
    out=ROOT/"site/assets/demo.mp4"
    cmd=["ffmpeg","-hide_banner","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-framerate",str(FPS),"-i","-","-an","-c:v","libx264","-crf","20","-preset","veryfast","-pix_fmt","yuv420p","-movflags","+faststart",str(out)]
    p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    for i in range(FPS*SECONDS):
        p.stdin.write(frame(i/FPS).tobytes())
    p.stdin.close()
    if p.wait():raise SystemExit("ffmpeg failed")
    frame(2).save(ROOT/"site/assets/demo-poster.png")
    print(out)
if __name__=="__main__":main()
