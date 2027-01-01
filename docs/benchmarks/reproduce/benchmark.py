"""Deterministic, credential-free CLI benchmark. Use only trusted fixture scripts."""
import argparse, json, os, pathlib, shutil, statistics, subprocess, time, re

HERE = pathlib.Path(__file__).resolve().parent
ap=argparse.ArgumentParser()
ap.add_argument('--node', required=True)
ap.add_argument('--handoff', required=True)
ap.add_argument('--comanda', required=True)
ap.add_argument('--out', required=True)
args=ap.parse_args()
node=str(pathlib.Path(args.node).resolve()); hcli=str(pathlib.Path(args.handoff).resolve()); cb=str(pathlib.Path(args.comanda).resolve())
root=pathlib.Path(args.out).resolve(); root.mkdir(parents=True,exist_ok=False)
base_env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':'/dev/null'}
expected={'a.txt':'alpha\n','b.txt':'beta\n','c.txt':'alpha+beta\n'}
order=['a','b','c','verify']

def run(argv,cwd,home,timeout=45):
    home.mkdir(parents=True,exist_ok=True)
    t=time.monotonic_ns()
    p=subprocess.run(argv,cwd=cwd,env={**base_env,'HOME':str(home)},stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,timeout=timeout)
    return {'elapsed_ms':(time.monotonic_ns()-t)/1e6,'exit':p.returncode,'stdout':p.stdout,'stderr':p.stderr}

def git(cwd,*argv):
    p=subprocess.run(['git','-c','user.name=Bench','-c','user.email=bench@example.invalid',*argv],cwd=cwd,env={**base_env,'HOME':str(root/'git-home')},stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,check=True,timeout=15)
    return p.stdout.strip()

def setup(d):
    d.mkdir(); p=d/'repo'; p.mkdir(); shutil.copy(HERE/'bench_task.py',p/'bench_task.py'); git(p,'init','-q');git(p,'add','bench_task.py');git(p,'commit','-qm','Committed synthetic workload'); return p,git(p,'rev-parse','HEAD')

def traces(text):
    found={}
    for m in re.finditer(r'\{"step":\s*"(a|b|c|verify)"[^\r\n]*?\}',text):
        j=json.loads(m.group()); found[j['step']]=j
    return found

def check_artifacts(p):
    actual={x.name:x.read_text() for x in (p/'out').glob('*.txt')}; return actual==expected

def summarize_traces(items):
    assert set(items)==set(order),items
    t=items
    overlap=min(t['a']['end_ns'],t['b']['end_ns'])-max(t['a']['start_ns'],t['b']['start_ns'])
    assert overlap>0,'roots did not overlap'
    assert max(t['a']['end_ns'],t['b']['end_ns'])<=t['c']['start_ns']<=t['c']['end_ns']<=t['verify']['start_ns'],'dependency order not respected'
    return {'a_b_overlap_ms':overlap/1e6,'work_span_ms':(t['verify']['end_ns']-min(t['a']['start_ns'],t['b']['start_ns']))/1e6,'step_durations_ms':{k:(t[k]['end_ns']-t[k]['start_ns'])/1e6 for k in order}}

def one(tool,kind,num):
    d=root/f'{kind}-{num}-{tool}'; p,initial=setup(d)
    home=root/f'{tool}-warm-home' if kind in ('warm_home','warmup') else d/'fresh-home'
    if tool=='handoff':
        argv=[node,hcli,'run',str(HERE/'handoff.yaml'),'--repo',str(p),'--home',str(d/'state'),'--allow-exec','--json']
        q=run(argv,p,home); j=json.loads(q['stdout']); outcome=j['status']; assert q['exit']==0 and outcome=='complete',q
        assert j['attempts']==4 and all(s['status']=='complete' and s['attempts']==1 for s in j['steps'].values()),j
        state=d/'state'/j['id']; dest=state/'integration'; text='\n'.join((state/'logs'/f'{k}-1.log').read_text() for k in order)
        assert git(p,'rev-parse','HEAD')==initial and not git(p,'status','--porcelain')
        source_untouched=True; integration_commits=int(git(dest,'rev-list','--count',f'{initial}..HEAD')); assert integration_commits==3
        receipts=len(list((state/'receipts').glob('*.json'))); assert receipts==4
    else:
        argv=[cb,'process',str(HERE/'comanda.yaml')]
        # Workflow path affects file resolution. Place its own YAML beside the
        # workload before timed launch; commit it to keep the fixture baseline clean.
        shutil.copy(HERE/'comanda.yaml',p/'comanda.yaml');git(p,'add','comanda.yaml');git(p,'commit','-qm','Comanda workflow');initial=git(p,'rev-parse','HEAD')
        argv=[cb,'process','comanda.yaml'];q=run(argv,p,home); outcome='exit0' if q['exit']==0 else f'exit{q["exit"]}'
        assert q['exit']==0,q
        dest=p;text=q['stdout']+'\n'+q['stderr'];source_untouched=not bool(git(p,'status','--porcelain'));integration_commits=0;receipts=None
        assert git(p,'rev-parse','HEAD')==initial
    assert check_artifacts(dest),str(dest)
    (d/'stdout.log').write_text(q['stdout']);(d/'stderr.log').write_text(q['stderr'])
    markers=traces(text)
    missing_stdout=sorted(set(order)-set(markers))
    for key in ('a','b'):
        markers[key]=json.loads((dest/'out'/f'{key}-timing.json').read_text())
    tr=summarize_traces(markers)
    result={'tool':tool,'kind':kind,'repetition':num,'elapsed_ms':round(q['elapsed_ms'],3),'exit_code':q['exit'],'outcome':outcome,'artifact_check':True,'dependency_order':True,'parallel_overlap':True,'original_checkout_untouched':source_untouched,'accepted_git_commits':integration_commits,'durable_step_receipts':receipts,'missing_stdout_markers':missing_stdout,**tr}
    print(json.dumps(result),flush=True);return result

rows=[]
# Fresh HOME first runs have no persistent tool home; installation, fixture setup,
# verification preparation are not timed; OS page caches were not dropped.
# CLI process startup, its actual execution and exit ARE timed.
# Warm HOME means reuse of tool home after an untimed warmup, but a new process, independent
# committed fixture and (for Handoff Chains) independent run-state directory.
for kind,reps in [('fresh_home',3),('warm_home',5)]:
    if kind=='warm_home':
        for tool in ('handoff','comanda'): one(tool,'warmup',0)
    for i in range(1,reps+1):
        for tool in (['handoff','comanda'] if i%2 else ['comanda','handoff']):
            rows.append(one(tool,kind,i))
            (root/'rows.json').write_text(json.dumps(rows,indent=2)+'\n')
summary={}
for kind in ['fresh_home','warm_home']:
    summary[kind]={}
    for tool in ['handoff','comanda']:
        a=[r['elapsed_ms'] for r in rows if r['kind']==kind and r['tool']==tool]
        summary[kind][tool]={'n':len(a),'median_ms':round(statistics.median(a),3),'min_ms':min(a),'max_ms':max(a)}
(root/'summary.json').write_text(json.dumps(summary,indent=2)+'\n');print(json.dumps(summary,indent=2))
