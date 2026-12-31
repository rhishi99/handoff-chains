import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {validateWorkflow} from '../src/config.js';
import {createRun,executeRun} from '../src/engine.js';
import {git} from '../src/workspace.js';
import {runCommand} from '../src/adapter.js';
import {previewPlan} from '../src/plan.js';
import {read} from '../src/state.js';
import {evidenceReport} from '../src/report.js';
const cli=path.resolve(import.meta.dirname,'../bin/handoff-chains.js');
const cfg=(steps,extra={})=>validateWorkflow({version:1,name:'opus-regression',steps,...extra});
const cmd=(id,code,extra={})=>({id,type:'shell',command:process.execPath,args:['-e',code],...extra});
const gate=(code)=>({command:process.execPath,args:['-e',code]});
const mock=(id,extra={})=>({id,type:'mock',...extra});
function fixture(t,repo=false){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hc-opus-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const cwd=path.join(dir,'repo'),home=path.join(dir,'state');fs.mkdirSync(cwd);
  if(repo){
    git(cwd,['init','-q']);
    fs.writeFileSync(path.join(cwd,'seed'),'original');
    fs.writeFileSync(path.join(cwd,'.gitignore'),'build/\n');
    git(cwd,['add','.']);git(cwd,['commit','-m','initial']);
  }
  return {dir,cwd,home};
}
async function execute(t,steps,options={}){
  const f=fixture(t,true);
  const run=createRun(cfg(steps,options),{...f,allowExec:true});
  const s=await executeRun(run.dir,{allowExec:true});
  return {...f,run,s};
}
function cliRun(f,args){
  return spawnSync(process.execPath,[cli,...args],{cwd:f.dir,encoding:'utf8'});
}
for(const tracked of [false,true])test('ignored action artifact cannot be evidence for '+(tracked?'a tracked candidate':'a no-op candidate'),async t=>{
  const f=await execute(t,[cmd('build',"const f=require('fs');f.mkdirSync('build');f.writeFileSync('build/out.txt','ignored');"+(tracked?"f.writeFileSync('changed.txt','tracked')":""),{
    scope:['**'],gates:[gate("if(!require('fs').existsSync('build/out.txt'))process.exit(1)")]
  })]);
  assert.equal(f.s.status,'parked',JSON.stringify(f.s));
  assert.match(f.s.steps.build.reason,/Gate 1 failed/i);
  assert.equal(f.s.repo.head,f.s.repo.base);
});
test('clean candidate gate suite can create its own ignored artifacts and records clean evidence',async t=>{
  const f=await execute(t,[cmd('build',"const f=require('fs');f.mkdirSync('build');f.writeFileSync('build/action.txt','ignored');f.writeFileSync('changed.txt','tracked')",{
    gates:[gate("const f=require('fs');if(f.existsSync('build/action.txt'))process.exit(1);f.mkdirSync('build');f.writeFileSync('build/gate.txt','generated')"),gate("const f=require('fs');if(f.readFileSync('changed.txt','utf8')!=='tracked'||f.readFileSync('build/gate.txt','utf8')!=='generated')process.exit(1)")]
  })]);
  assert.equal(f.s.status,'complete',JSON.stringify(f.s));
  const report=evidenceReport(f.run.dir);assert.ok(report.steps[0].gateResults.every(g=>g.cleanCandidate&&g.ok));
  assert.ok(fs.existsSync(path.join(f.run.dir,'integration','changed.txt')));
  assert.equal(fs.existsSync(path.join(f.run.dir,'integration','build')),false);
});
test('git commit signing preference does not break task snapshots or landings',async t=>{
  const f=fixture(t,true);
  // Repository-local fixture only; do not mutate global settings or invoke real signing keys.
  git(f.cwd,['config','--local','commit.gpgSign','true']);
  git(f.cwd,['config','--local','gpg.program','missing-handoff-fixture-signing-program']);
  const run=createRun(cfg([cmd('write',"require('fs').writeFileSync('ok.txt','ok')")]),{...f,allowExec:true});
  const s=await executeRun(run.dir,{allowExec:true});
  assert.equal(s.status,'complete',JSON.stringify(s));
  assert.notEqual(s.repo.base,s.repo.head);
  assert.equal(git(f.cwd,['config','--local','commit.gpgSign']),'true');
});
test('read-only no-commit gate must be rerun on combined current accepted tree',async t=>{
  const f=fixture(t,true), marker=path.join(f.dir,'writer-landed');
  const wait="const fs=require('fs');const started=Date.now();const t=setInterval(()=>{if(fs.existsSync("+JSON.stringify(marker)+"))clearInterval(t);else if(Date.now()-started>10000)process.exit(4)},20)";
  const run=createRun(cfg([
    cmd('write',"require('fs').writeFileSync('a.txt','accepted')",{scope:['a.txt']}),
    cmd('check',wait,{writes:false,scope:['b.txt'],gates:[gate("if(require('fs').existsSync('a.txt'))process.exit(1)")]})
  ],{maxParallel:2}),{...f,allowExec:true});
  const poll=setInterval(()=>{try{if(read(run.dir).steps.write.status==='complete')fs.writeFileSync(marker,'ready')}catch{}},20);
  let s;try{s=await executeRun(run.dir,{allowExec:true})}finally{clearInterval(poll)}
  assert.equal(s.steps.write.status,'complete');
  assert.equal(s.steps.check.status,'parked',JSON.stringify(s));
  assert.match(s.steps.check.reason,/Combined gate/);
  assert.ok(fs.existsSync(path.join(run.dir,'integration','a.txt')));
});
test('mixed approval and parked work exits nonzero and exposes failure IDs',t=>{
  const f=fixture(t);const wf=path.join(f.dir,'mixed.json');
  fs.writeFileSync(wf,JSON.stringify({version:1,name:'mixed',steps:[mock('bad',{mock:{failAttempts:10}}),{id:'owner',type:'approval'}]}));
  const r=cliRun(f,['run',wf,'--home',f.home,'--json']);
  assert.equal(r.status,1,r.stderr+' '+r.stdout);
  const state=JSON.parse(r.stdout);assert.deepEqual(state.needsAttention,['bad']);assert.equal(state.steps.owner.status,'waiting-approval');
});
test('repo selector is repeatable on status, approve, resume and report',t=>{
  const f=fixture(t);const wf=path.join(f.dir,'repo.json');
  fs.writeFileSync(wf,JSON.stringify({version:1,name:'repo',steps:[mock('first'),{id:'owner',type:'approval',dependsOn:['first']},mock('next',{dependsOn:['owner']})]}));
  const call=(...args)=>cliRun(f,[...args,'--repo',f.cwd,'--json']);
  const r=call('run',wf);assert.equal(r.status,0,r.stderr);const run=JSON.parse(r.stdout);
  assert.equal(call('status',run.id).status,0);
  assert.equal(call('approve',run.id,'owner').status,0);
  const resumed=call('resume',run.id);assert.equal(resumed.status,0,resumed.stderr);assert.equal(JSON.parse(resumed.stdout).status,'complete');
  assert.equal(call('report',run.id).status,0);
});
test('overlapping read-only scopes may run concurrently; overlapping writer still reserves scope',async t=>{
  const f=fixture(t);
  const d=cfg([mock('r1',{writes:false,mock:{delayMs:150}}),mock('r2',{writes:false,mock:{delayMs:150}}),mock('writer',{writes:true,mock:{delayMs:20}})],{maxParallel:3});
  const plan=previewPlan(d);assert.deepEqual(plan.waves,[['r1','r2'],['writer']]);
  const run=createRun(d,f);const result=await executeRun(run.dir);assert.equal(result.status,'complete');
  const ev=fs.readFileSync(path.join(run.dir,'events.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
  const at=(type,id)=>ev.findIndex(e=>e.type===type&&e.step===id);
  assert.ok(at('step.started','r2')<at('step.complete','r1'));
  assert.ok(at('step.started','writer')>at('step.complete','r1')&&at('step.started','writer')>at('step.complete','r2'));
});
test('Windows npm and npx shims resolve without shell parsing',async t=>{
  if(process.platform!=='win32')return t.skip('Windows launcher regression');
  const f=fixture(t);
  for(const command of ['npm','npx']){
    const log=path.join(f.dir,command+'.log');
    const r=await runCommand(command,['--version'],{cwd:f.cwd,log,timeoutMs:10000});
    assert.equal(r.ok,true,JSON.stringify(r));
    assert.match(fs.readFileSync(log,'utf8'),/^\d+\.\d+\.\d+$/m);
  }
});
test('Windows timeout terminates active descendant of launched command',async t=>{
  if(process.platform!=='win32')return t.skip('Windows process-tree cleanup');
  const f=fixture(t);const marker=path.join(f.dir,'descendant.txt'),ready=path.join(f.dir,'child-started');
  const descendant="require('fs').writeFileSync("+JSON.stringify(ready)+",'yes');setTimeout(()=>require('fs').writeFileSync("+JSON.stringify(marker)+",'late'),2000)";
  const parent="require('child_process').spawn(process.execPath,['-e',"+JSON.stringify(descendant)+"],{stdio:'ignore',windowsHide:true});setInterval(()=>{},300)";
  const r=await runCommand(process.execPath,['-e',parent],{cwd:f.cwd,log:path.join(f.dir,'tree.log'),timeoutMs:900});
  assert.equal(r.ok,false);assert.equal(r.reason,'timeout');
  await new Promise(resolve=>setTimeout(resolve,2200));
  assert.equal(fs.existsSync(ready),true,'descendant did not start; cleanup was not exercised');
  assert.equal(fs.existsSync(marker),false,'descendant survived timeout and wrote a late marker');
});

