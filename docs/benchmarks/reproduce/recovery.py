"""One deliberately failed command, signal availability, explicit retry or full rerun."""
import argparse,json,os,pathlib,re,shutil,subprocess,time
H=pathlib.Path(__file__).resolve().parent
p=argparse.ArgumentParser();p.add_argument('--node',required=True);p.add_argument('--handoff',required=True);p.add_argument('--comanda',required=True);p.add_argument('--out',required=True);a=p.parse_args();root=pathlib.Path(a.out).resolve();root.mkdir(parents=True,exist_ok=False)
node=str(pathlib.Path(a.node).resolve()); hcli=str(pathlib.Path(a.handoff).resolve()); cb=str(pathlib.Path(a.comanda).resolve()); env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':'/dev/null'}

def cmd(argv,cwd,home):
 home.mkdir(exist_ok=True); t=time.monotonic_ns(); r=subprocess.run(argv,cwd=cwd,env={**env,'HOME':str(home)},stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,timeout=45);return {'elapsed_ms':round((time.monotonic_ns()-t)/1e6,3),'exit':r.returncode,'stdout':r.stdout,'stderr':r.stderr}
def git(p,*argv):
 r=cmd(['git','-c','user.name=Bench','-c','user.email=bench@example.invalid',*argv],p,root/'git-home');assert r['exit']==0,r;return r['stdout'].strip()
def setup(tool):
 d=root/tool;d.mkdir();p=d/'repo';p.mkdir();m=d/'available';t=(H/'bench_task.py').read_text();t=t.replace("elif step=='c':\n", "elif step=='c':\n    if len(sys.argv)==3 and not pathlib.Path(sys.argv[2]).is_file():\n        print('SYNTHETIC UNAVAILABLE: c exits 17',flush=True);sys.exit(17)\n");(p/'bench_task.py').write_text(t)
 if tool=='handoff':
  t=(H/'handoff.yaml').read_text().replace('maxAttempts: 4','maxAttempts: 8').replace("args: ['-B', 'bench_task.py', 'c']",f"args: ['-B', 'bench_task.py', 'c', '{m}']")
  w=d/'workflow.yaml'; w.write_text(t)
 else:
  t=(H/'comanda.yaml').read_text().replace("tool: python3 -B bench_task.py c'",f"tool: python3 -B bench_task.py c {m}'");w=p/'workflow.yaml';w.write_text(t)
 git(p,'init','-q');git(p,'add','.');git(p,'commit','-qm','Synthetic recoverable workflow');return d,p,m,w,git(p,'rev-parse','HEAD')
def save(d,stage,r):
 (d/(stage+'-stdout.log')).write_text(r['stdout']);(d/(stage+'-stderr.log')).write_text(r['stderr'])
def statuses(j):return {k:{'status':v['status'],'attempts':v['attempts'],'reason':v['reason']} for k,v in j['steps'].items()}
def file_state(p):
 return {x.name:x.read_text() for x in (p/'out').glob('*.txt')}
def markers(t):
 return sorted(set(re.findall(r'"step":\s*"(a|b|c|verify)"',t)))
results={}
d,p,m,w,base=setup('handoff');home=d/'home'; state=d/'state'; first=cmd([node,hcli,'run',str(w),'--repo',str(p),'--home',str(state),'--allow-exec','--json'],p,home);save(d,'first',first); f=json.loads(first['stdout']); rid=f['id']; accepted=state/rid/'integration'; before=file_state(accepted); st=statuses(f); print('HANDOFF FIRST',first['exit'],f['status'],st,before,flush=True)
assert f['status']=='parked' and st['a']['status']=='complete' and st['b']['status']=='complete' and st['c']['status']=='parked' and st['verify']['status']=='blocked';assert before=={'a.txt':'alpha\n','b.txt':'beta\n'}
assert len(list((state/rid/'receipts').glob('*.json')))==3
m.write_text('synthetic dependency available\n');retry=cmd([node,hcli,'retry',rid,'c','--home',str(state),'--json'],p,home);save(d,'retry',retry);assert retry['exit']==0,retry
last=cmd([node,hcli,'resume',rid,'--home',str(state),'--allow-exec','--json'],p,home);save(d,'resume',last); j=json.loads(last['stdout']);end=statuses(j);after=file_state(accepted);print('HANDOFF RESUME',last['exit'],j['status'],end,after,flush=True)
assert last['exit']==0 and j['status']=='complete' and j['attempts']==5;assert all(end[k]['attempts']==1 for k in ('a','b','verify'));assert end['c']['attempts']==2; assert git(p,'rev-parse','HEAD')==base and not git(p,'status','--porcelain');assert len(list((state/rid/'receipts').glob('*.json')))==5
assert after=={'a.txt':'alpha\n','b.txt':'beta\n','c.txt':'alpha+beta\n'}
results['handoff']={'first_exit':first['exit'],'first_status':f['status'],'first_steps':st,'first_artifacts':before,'first_elapsed_ms':first['elapsed_ms'],'explicit_retry_exit':retry['exit'],'retry_elapsed_ms':retry['elapsed_ms'],'resume_exit':last['exit'],'resume_status':j['status'],'resume_elapsed_ms':last['elapsed_ms'],'final_steps':end,'final_artifacts':after,'roots_reexecuted':False,'durable_attempt_receipts':5,'original_source_clean':True}
d,p,m,w,base=setup('comanda');home=d/'home'; first=cmd([cb,'process','workflow.yaml'],p,home);save(d,'first',first);before=file_state(p); first_text=first['stdout']+'\n'+first['stderr']; root_before={k:json.loads((p/'out'/f'{k}-timing.json').read_text()) for k in ('a','b')};print('COMANDA FIRST',first['exit'],markers(first_text),before,flush=True)
m.write_text('synthetic dependency available\n');last=cmd([cb,'process','workflow.yaml'],p,home);save(d,'rerun',last);after=file_state(p);root_after={k:json.loads((p/'out'/f'{k}-timing.json').read_text()) for k in ('a','b')}; roots_again=all(root_after[k]['start_ns']>root_before[k]['start_ns'] for k in root_before);print('COMANDA RERUN',last['exit'],markers(last['stdout']+'\n'+last['stderr']),after,'roots_again',roots_again,flush=True)
assert last['exit']==0 and roots_again and after=={'a.txt':'alpha\n','b.txt':'beta\n','c.txt':'alpha+beta\n'}
results['comanda']={'first_exit':first['exit'],'first_stdout_markers':markers(first_text),'first_artifacts':before,'first_elapsed_ms':first['elapsed_ms'],'failure_diagnostic_found':('SYNTHETIC UNAVAILABLE' in first_text or 'exit status 17' in first_text),'rerun_exit':last['exit'],'rerun_elapsed_ms':last['elapsed_ms'],'final_artifacts':after,'roots_reexecuted':roots_again,'original_source_clean':not bool(git(p,'status','--porcelain')),'notes':'Plain workflow rerun; did not test stateful agentic-loop retry/resume.'}
(root/'recovery-results.json').write_text(json.dumps(results,indent=2)+'\n');print(json.dumps(results,indent=2))
