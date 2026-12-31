import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync,spawnSync} from 'node:child_process';
import {validateWorkflow} from '../src/config.js';
import {createRun,executeRun,inspect,approve,retry,stop,expandWorkflow} from '../src/engine.js';
import {read,event,receipt,save} from '../src/state.js';
import {git} from '../src/workspace.js';
import {agentArgv,verifyOpenCode,childEnvironment,runCommand} from '../src/adapter.js';

const root=path.resolve(import.meta.dirname,'..');
const cli=path.join(root,'bin/handoff-chains.js');
function fixture(t,withGit=false){
  const p=fs.mkdtempSync(path.join(os.tmpdir(),'handoff-test-'));
  t.after(()=>fs.rmSync(p,{recursive:true,force:true}));
  const cwd=path.join(p,'repo'),home=path.join(p,'state');fs.mkdirSync(cwd);
  if(withGit){
    git(cwd,['init','-q']);
    fs.writeFileSync(path.join(cwd,'base.txt'),'base\n');
    git(cwd,['add','base.txt']);git(cwd,['commit','-m','base']);
  }
  return {p,cwd,home};
}
const config=(steps,other={})=>validateWorkflow({name:'test-chain',version:1,steps,...other});
const mock=(id,other={})=>({id,type:'mock',...other});
const cmd=(id,code,other={})=>({id,type:'shell',command:process.execPath,args:['-e',code],...other});
const setup=(t,steps,{withGit=false,other={},...flags}={})=>{
  const f=fixture(t,withGit);const c=config(steps,other);return {...f,...createRun(c,{...f,...flags}),c};
};
const by=(state,id)=>state.steps[id].status;

test('dependency, retries, block propagation, and durable completion receipts',async t=>{
  const f=setup(t,[
    mock('retry',{maxAttempts:2,mock:{failAttempts:1}}),
    mock('bad',{dependsOn:['retry'],mock:{failAttempts:20}}),
    mock('blocked',{dependsOn:['bad']}),
    mock('independent')
  ]);
  const s=await executeRun(f.dir);
  assert.equal(s.status,'parked');assert.equal(s.attempts,4);
  assert.equal(by(s,'retry'),'complete');assert.equal(by(s,'bad'),'parked');assert.equal(by(s,'blocked'),'blocked');assert.equal(by(s,'independent'),'complete');
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.dir,'receipts','retry-2.json'))).ok,true);
  retry(f.dir,'bad');const s2=await executeRun(f.dir,{resume:true});
  assert.equal(s2.attempts,5);assert.equal(by(s2,'retry'),'complete');
});
test('approval binds to ready step, resume only after approval',async t=>{
  const f=setup(t,[mock('prepare'),{id:'gate',type:'approval',dependsOn:['prepare']},mock('after',{dependsOn:['gate']})]);
  assert.throws(()=>approve(f.dir,'gate'),/not waiting/);
  assert.equal((await executeRun(f.dir)).status,'waiting-approval');
  assert.equal(by(inspect(f.dir),'after'),'pending');
  approve(f.dir,'gate');
  assert.equal((await executeRun(f.dir,{resume:true})).status,'complete');
  assert.equal(read(f.dir).steps.prepare.attempts,1);
  assert.throws(()=>approve(f.dir,'gate'),/not waiting/);
});
test('disjoint scopes truly overlap; intersecting scopes serialize',async t=>{
  const f=setup(t,[
    mock('a',{writes:true,scope:['a'],mock:{delayMs:140}}),
    mock('b',{writes:true,scope:['b'],mock:{delayMs:140}}),
    mock('c',{writes:true,scope:['a'],mock:{delayMs:10}})
  ],{other:{maxParallel:3}});
  assert.equal((await executeRun(f.dir)).status,'complete');
  const ev=fs.readFileSync(path.join(f.dir,'events.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
  const at=(type,step)=>ev.findIndex(e=>e.type===type&&e.step===step);
  assert(at('step.started','b')<at('step.complete','a'));
  assert(at('step.started','c')>at('step.complete','a'));
});
test('run/step budgets and timeout are enforced',async t=>{
  const f=setup(t,[mock('a',{timeoutMs:30,mock:{delayMs:100}}),mock('b')],{other:{budget:{maxAttempts:1,timeoutMs:500}}});
  const s=await executeRun(f.dir);assert.equal(s.attempts,1);
  assert.match(s.steps.a.reason,/timeout/);assert.match(s.steps.b.reason,/budget/);
});
test('stop does not silently replay a running attempt; explicit retry unblocks dependents',async t=>{
  const f=setup(t,[mock('a',{mock:{delayMs:200}}),mock('b',{dependsOn:['a']})]);
  const p=executeRun(f.dir);setTimeout(()=>stop(f.dir),50);
  const s=await p;assert.equal(s.status,'stopped');assert.equal(by(s,'a'),'stopped');
  retry(f.dir,'a');assert.equal((await executeRun(f.dir,{resume:true})).status,'complete');
  assert.equal(read(f.dir).steps.a.attempts,2);
});
test('recovery parks uncertain interrupted attempt rather than duplicate execution',async t=>{
  const f=setup(t,[mock('a'),mock('b',{dependsOn:['a']})]);
  const st=read(f.dir);st.steps.a.status='running';st.steps.a.attempts=1;st.attempts=1;save(f.dir,st);
  const s=await executeRun(f.dir,{resume:true});assert.match(s.steps.a.reason,/outcome uncertain/);assert.equal(by(s,'b'),'blocked');
  assert.equal(s.attempts,1);
});
test('recovery trusts durable successful receipt, not duplicate execution',async t=>{
  const f=setup(t,[mock('a'),mock('b',{dependsOn:['a']})]);
  const st=read(f.dir);st.steps.a.status='running';st.steps.a.attempts=1;st.attempts=1;save(f.dir,st);
  receipt(f.dir,'a',1,{ok:true,step:'a',attempt:1});
  const s=await executeRun(f.dir,{resume:true});assert.equal(s.status,'complete');assert.equal(s.attempts,2);
});
test('child chain expands qualified steps, dependency order and barrier',async t=>{
  const d=config([{id:'nested',type:'chain',workflow:'child.yaml'},{id:'after',type:'mock',dependsOn:['nested']}]);
  d.steps[0].child=config([mock('one'),mock('two',{dependsOn:['one']})]);
  const f=fixture(t);const {dir}=createRun(d,f);
  const s=await executeRun(dir);assert.equal(s.status,'complete');
  assert.equal(by(s,'nested.one'),'complete');assert.equal(by(s,'nested.two'),'complete');assert.equal(by(s,'nested'),'complete');assert.equal(by(s,'after'),'complete');
});
test('commands and agent permission fail before creating state',t=>{
  const f=fixture(t,true);
  assert.throws(()=>createRun(config([cmd('x','console.log("hey")')]),f),/allow-exec/);
  assert.throws(()=>createRun(config([{id:'a',type:'agent',provider:'opencode',prompt:'hello',model:'opencode/model'}]),f),/allow-agent/);
  assert(!fs.existsSync(f.home));
});
test('shell in independent Git worktrees lands exact files for downstream tasks, never modifies source checkout',async t=>{
  const f=setup(t,[
    cmd('a',"require('fs').writeFileSync('a.txt','hello')",{scope:['a.txt'],gates:[{command:process.execPath,args:['-e',"if(require('fs').readFileSync('a.txt','utf8')!=='hello')process.exit(1)"]}]}),
    cmd('b',"require('fs').writeFileSync('b.txt','world')",{scope:['b.txt']}),
    cmd('verify',"let f=require('fs');if(f.readFileSync('a.txt','utf8')!=='hello'||f.readFileSync('b.txt','utf8')!=='world')process.exit(1)",{dependsOn:['a','b'],writes:false})
  ],{withGit:true,allowExec:true,other:{maxParallel:2}});
  const s=await executeRun(f.dir,{allowExec:true});
  assert.equal(s.status,'complete',JSON.stringify(s));
  assert.equal(fs.existsSync(path.join(f.cwd,'a.txt')),false);
  assert.equal(fs.readFileSync(path.join(f.dir,'integration','a.txt'),'utf8'),'hello');
  assert.equal(fs.readFileSync(path.join(f.dir,'integration','b.txt'),'utf8'),'world');
  assert.equal(git(f.cwd,['status','--porcelain']),'');
});
test('scope, read-only, gate failure and gate mutation stop acceptance',async t=>{
  const f=setup(t,[
    cmd('scope',"require('fs').writeFileSync('bad.txt','x')",{scope:['allowed.txt']}),
    cmd('review',"require('fs').writeFileSync('bad.txt','x')",{writes:false}),
    cmd('gate',"require('fs').writeFileSync('a.txt','x')",{gates:[{command:process.execPath,args:['-e','process.exit(2)']}]}),
    cmd('gate-edit',"require('fs').writeFileSync('b.txt','x')",{gates:[{command:process.execPath,args:['-e',"require('fs').writeFileSync('b.txt','y')"]}]})
  ],{withGit:true,allowExec:true});
  const s=await executeRun(f.dir,{allowExec:true});
  assert.equal(s.status,'parked');assert.match(s.steps.scope.reason,/Scope violation/);assert.match(s.steps.review.reason,/Read-only/);assert.match(s.steps.gate.reason,/Gate 1 failed/);assert.match(s.steps['gate-edit'].reason,/modified accepted tree/);
  assert.equal(git(f.dir+'/integration',['rev-parse','HEAD']),git(f.cwd,['rev-parse','HEAD']));
});
test('command provider argv, prompt metadata, no shell interpolation and scrubbed env',async t=>{
  const f=setup(t,[
    {id:'agent',type:'agent',provider:'command',command:process.execPath,args:['-e',"let x=process.argv[1];if(!x.includes('Prior dependency receipt metadata')||!x.includes('literal ; echo danger'))process.exit(4);console.log('verified')"],prompt:'literal ; echo danger',writes:false}
  ],{withGit:true,allowExec:true,allowAgent:true});
  const s=await executeRun(f.dir,{allowExec:true,allowAgent:true});assert.equal(s.status,'complete',JSON.stringify(s));
  assert.equal(childEnvironment({PATH:'x',API_KEY:'bad',GITHUB_TOKEN:'bad'}).PATH,'x');assert(!('API_KEY' in childEnvironment({API_KEY:'bad'})));
});
test('OpenCode command requires explicit model and fail-closed JSONL output',t=>{
  assert.deepEqual(agentArgv({provider:'opencode',model:'p/m',prompt:'hello'},'/tmp/work').args,['--pure','run','--model','p/m','--format','json','--dir','/tmp/work','hello']);
  const {p}=fixture(t);const log=path.join(p,'log');
  for(const data of ['', '{}\n', '{"type":"error"}\n','nonsense\n']){
    fs.writeFileSync(log,data);assert.throws(()=>verifyOpenCode(log));
  }
  fs.writeFileSync(log,'{"type":"text","part":{"text":"ok"}}\n{"type":"step_finish","part":{"reason":"stop"}}\n');
  assert.doesNotThrow(()=>verifyOpenCode(log));
});
test('subprocess timeout stops process',async t=>{
  const {p}=fixture(t);const res=await runCommand(process.execPath,['-e','setInterval(()=>{},1000)'],{cwd:p,log:path.join(p,'log'),timeoutMs:50});
  assert.equal(res.ok,false);assert.equal(res.reason,'timeout');
});
test('CLI entrypoint validates, runs, reports, approves, resumes and logs',t=>{
  const f=fixture(t);
  const workflow=path.join(f.p,'example.yaml');fs.writeFileSync(workflow,'version: 1\nname: cli-demo\nsteps:\n  - id: first\n    type: mock\n  - id: approve\n    type: approval\n    dependsOn: [first]\n  - id: next\n    type: mock\n    dependsOn: [approve]\n');
  const call=(...args)=>spawnSync(process.execPath,[cli,...args,'--home',f.home],{cwd:f.cwd,encoding:'utf8'});
  const valid=call('validate',workflow,'--json');assert.equal(valid.status,0,valid.stderr);assert.equal(JSON.parse(valid.stdout).valid,true);
  const run=call('run',workflow,'--json');assert.equal(run.status,0,run.stderr);const r=JSON.parse(run.stdout);assert.equal(r.status,'waiting-approval');
  assert.equal(call('approve',r.id,'approve').status,0);
  const resumed=call('resume',r.id,'--json');assert.equal(resumed.status,0,resumed.stderr);assert.equal(JSON.parse(resumed.stdout).status,'complete');
  assert.match(call('logs',r.id,'first').stdout,/mock completed/);
  assert.match(call('events',r.id).stdout,/approval.granted/);
});
test('combined gate catches incompatible disjoint changes and rolls back only candidate',async t=>{
  const f=setup(t,[
    cmd('a',"require('fs').writeFileSync('a.txt','a')",{scope:['a.txt']}),
    cmd('b',"setTimeout(()=>require('fs').writeFileSync('b.txt','b'),160)",{scope:['b.txt'],gates:[{command:process.execPath,args:['-e',"if(require('fs').existsSync('a.txt'))process.exit(1)"]}]})
  ],{withGit:true,allowExec:true,other:{maxParallel:2}});
  const s=await executeRun(f.dir,{allowExec:true});
  assert.equal(by(s,'a'),'complete');
  assert.equal(by(s,'b'),'parked');assert.match(s.steps.b.reason,/Combined gate/);
  assert(fs.existsSync(path.join(f.dir,'integration','a.txt')));
  assert(!fs.existsSync(path.join(f.dir,'integration','b.txt')));
});
test('approval requires refreshed explicit confirmation if integration HEAD moved',async t=>{
  const f=setup(t,[
    {id:'accept',type:'approval'},
    cmd('later',"require('fs').writeFileSync('new.txt','new')",{scope:['new.txt']})
  ],{withGit:true,allowExec:true,other:{maxParallel:2}});
  const s=await executeRun(f.dir,{allowExec:true});assert.equal(s.status,'waiting-approval');
  assert.notEqual(s.steps.accept.approval.integrationHead,s.repo.head);
  assert.throws(()=>approve(f.dir,'accept'),/Integration changed/);
  assert.equal(approve(f.dir,'accept').status,'complete');
});
test('definition hash rejects altered run state',t=>{
  const f=setup(t,[mock('a')]); const st=read(f.dir);
  st.definition.name='altered';save(f.dir,st);assert.throws(()=>inspect(f.dir),/digest mismatch/);
});
test('changed symlink rejected before landing',async t=>{
  if(process.platform==='win32')return t.skip('Windows symlink permission varies');
  const f=setup(t,[cmd('link',"require('fs').symlinkSync('/tmp','link')",{scope:['link']})],{withGit:true,allowExec:true});
  const s=await executeRun(f.dir,{allowExec:true});assert.match(s.steps.link.reason,/symlink/);
});
test('workflow dirty repo refused, including untracked data',t=>{
  const f=fixture(t,true);fs.writeFileSync(path.join(f.cwd,'dirty'),'user data');
  assert.throws(()=>createRun(config([cmd('x','console.log("x")')]),{...f,allowExec:true}),/not clean/);
  assert.equal(fs.readFileSync(path.join(f.cwd,'dirty'),'utf8'),'user data');
});

test('exact attempt budget still permits a cost-free approval transition',async t=>{
  const f=setup(t,[mock('one'),{id:'approve',type:'approval',dependsOn:['one']}],{other:{budget:{maxAttempts:1}}});
  const s=await executeRun(f.dir);assert.equal(s.attempts,1);assert.equal(by(s,'approve'),'waiting-approval');
  assert.equal(approve(f.dir,'approve').status,'complete');
});
test('exact attempt budget still completes child-chain barrier',async t=>{
  const d=config([{id:'child',type:'chain',workflow:'child.yaml'},{id:'review',type:'approval',dependsOn:['child']}],{budget:{maxAttempts:1}});
  d.steps[0].child=config([mock('run')]);
  const f=fixture(t);const {dir}=createRun(d,f);
  const s=await executeRun(dir);assert.equal(s.attempts,1);assert.equal(by(s,'child.run'),'complete');assert.equal(by(s,'child'),'complete');assert.equal(by(s,'review'),'waiting-approval');
});
test('run lock is exclusive and stale lock is preserved for deliberate operator recovery',async t=>{
  const {lockRun}=await import('../src/state.js');
  const f=setup(t,[mock('a')]);
  const release=lockRun(f.dir);
  try{assert.throws(()=>lockRun(f.dir),/already active/)}finally{release()}
  const lock=path.join(f.dir,'run.lock'),stale=JSON.stringify({pid:2147483647,nonce:'stale',at:0});
  fs.writeFileSync(lock,stale);
  assert.throws(()=>lockRun(f.dir),/Stale run lock/);assert.throws(()=>lockRun(f.dir),/Stale run lock/);
  assert.equal(fs.readFileSync(lock,'utf8'),stale);
  fs.unlinkSync(lock);const next=lockRun(f.dir);next();
});
test('POSIX timeout kills TERM-ignoring descendant even after direct child exits',async t=>{
  if(process.platform==='win32')return t.skip('POSIX process groups only');
  const {p}=fixture(t);
  const ready=path.join(p,'ready'),late=path.join(p,'late');
  const descendant="const fs=require('fs');process.on('SIGTERM',()=>{});fs.writeFileSync(process.argv[1],'ready');setTimeout(()=>{fs.writeFileSync(process.argv[2],'late');},1300);setInterval(()=>{},1000)";
  const parent="const cp=require('child_process');cp.spawn(process.execPath,['-e',process.argv[1],process.argv[2],process.argv[3]],{stdio:'ignore'});setInterval(()=>{},1000)";
  const res=await runCommand(process.execPath,['-e',parent,descendant,ready,late],{cwd:p,log:path.join(p,'log'),timeoutMs:400});
  assert.equal(res.reason,'timeout');assert(fs.existsSync(ready),'descendant must have started');
  await new Promise(r=>setTimeout(r,800));
  assert(!fs.existsSync(late),'TERM-ignoring descendant survived timeout');
});
test('OpenCode JSONL stdout is verified separately from warning stderr',async t=>{
  const {p}=fixture(t),log=path.join(p,'stdout.log'),stderrLog=path.join(p,'stderr.log');
  const events=[{type:'text',part:{text:'response'}},{type:'step_finish',part:{reason:'stop'}}];
  const code="console.error('provider warning');for(const e of JSON.parse(process.argv[1]))console.log(JSON.stringify(e))";
  const r=await runCommand(process.execPath,['-e',code,JSON.stringify(events)],{cwd:p,log,stderrLog,timeoutMs:3000});
  assert.equal(r.ok,true);assert.doesNotThrow(()=>verifyOpenCode(log));
  assert.match(fs.readFileSync(stderrLog,'utf8'),/provider warning/);
  assert.doesNotMatch(fs.readFileSync(log,'utf8'),/provider warning/);
});
test('approval records a concrete grant snapshot, not a lock on future dependent trees',async t=>{
  const f=setup(t,[
    {id:'permission',type:'approval'},
    cmd('writer',"require('fs').writeFileSync('new.txt','new')",{dependsOn:['permission'],scope:['new.txt']}),
    cmd('reader',"if(!require('fs').existsSync('new.txt'))process.exit(1)",{dependsOn:['permission','writer'],writes:false})
  ],{withGit:true,allowExec:true});
  const first=await executeRun(f.dir,{allowExec:true});
  assert.equal(first.status,'waiting-approval');
  const approved=approve(f.dir,'permission');assert.equal(approved.steps.permission.approval.approvedHead,first.repo.head);assert(approved.steps.permission.approval.approvedAt);
  const final=await executeRun(f.dir,{allowExec:true,resume:true});
  assert.equal(final.status,'complete');assert.notEqual(final.repo.head,first.repo.head);assert.equal(final.steps.permission.approval.approvedHead,first.repo.head);
});

test('CLI OpenCode mock executable records both streams and accepts only JSONL response events',t=>{
  if(process.platform==='win32')return t.skip('POSIX executable shebang fixture');
  const f=fixture(t,true), fake=path.join(f.p,'opencode-fixture');
  fs.writeFileSync(fake,"#!/usr/bin/env node\nconsole.error('diagnostic warning');console.log(JSON.stringify({type:'text',part:{text:'a response'}}));console.log(JSON.stringify({type:'step_finish',part:{reason:'stop'}}));\n",{mode:0o700});
  const workflow=path.join(f.p,'opencode.json');
  fs.writeFileSync(workflow,JSON.stringify({version:1,name:'agent-example',steps:[{id:'inspect',type:'agent',provider:'opencode',model:'local/fixture',prompt:'read only',writes:false}]}));
  const call=(...args)=>spawnSync(process.execPath,[cli,...args,'--home',f.home],{cwd:f.cwd,encoding:'utf8',env:{...process.env,HANDOFF_CHAINS_OPENCODE_BIN:fake}});
  const result=call('run',workflow,'--allow-agent','--json');assert.equal(result.status,0,result.stderr+'\n'+result.stdout);
  const s=JSON.parse(result.stdout);assert.equal(s.status,'complete');assert.match(s.steps.inspect.stderrLog,/stderr\.log$/);
  const logs=call('logs',s.id,'inspect');assert.equal(logs.status,0,logs.stderr);assert.match(logs.stdout,/diagnostic warning/);assert.match(logs.stdout,/a response/);
});

test('normal POSIX leader exit with live descendant fails closed before Git acceptance',async t=>{
  if(process.platform==='win32')return t.skip('POSIX process groups only');
  const descendant="const fs=require('fs');process.on('SIGTERM',()=>{});fs.writeFileSync('ready.txt','ready');setTimeout(()=>fs.writeFileSync('late.txt','unexpected'),1300);setInterval(()=>{},1000)";
  const parent="const fs=require('fs'),cp=require('child_process');const sub=cp.spawn(process.execPath,['-e',process.argv[1]],{stdio:'ignore'});sub.unref();for(let i=0;i<100&&!fs.existsSync('ready.txt');i++)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);if(!fs.existsSync('ready.txt'))process.exit(9);fs.writeFileSync('candidate.txt','candidate')";
  const f=setup(t,[{id:'writer',type:'shell',command:process.execPath,args:['-e',parent,descendant],scope:['**']}],{withGit:true,allowExec:true});
  const s=await executeRun(f.dir,{allowExec:true});
  assert.equal(by(s,'writer'),'parked');assert.match(s.steps.writer.reason,/process group remains active/);
  const wd=read(f.dir).steps.writer.workspace;
  assert(fs.existsSync(path.join(wd,'ready.txt')),'descendant must have started');
  assert(fs.existsSync(path.join(wd,'candidate.txt')),'leader completed its main action');
  assert(!fs.existsSync(path.join(f.dir,'integration','candidate.txt')),'candidate must not be accepted');
  await new Promise(r=>setTimeout(r,1000));
  assert(!fs.existsSync(path.join(wd,'late.txt')),'descendant must not write after leader exit');
});
