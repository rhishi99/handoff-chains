import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validateWorkflow} from '../src/config.js';
import {previewPlan,planMermaid} from '../src/plan.js';
import {evidenceReport} from '../src/report.js';
import {createRun,executeRun} from '../src/engine.js';
const workflow=(steps)=>validateWorkflow({version:1,name:'proof-test',maxParallel:2,steps});
test('plan previews dependencies, limits and overlapping scopes without embedding prompts',()=>{
  const d=workflow([{id:'one',type:'mock',writes:true,scope:['a']},{id:'two',type:'mock',writes:true,scope:['b']},{id:'three',type:'mock',writes:true,scope:['a']},{id:'review',type:'approval',dependsOn:['one','two','three']}]);
  const p=previewPlan(d);
  assert.deepEqual(p.waves,[['one','two'],['three'],['review']]);
  assert.equal(p.steps.at(-1).operatorApproval,true);
  assert.match(planMermaid(p),/n0 --> n3/);
  assert.equal(p.permissions.exec,false);
});
test('portable report has receipt and output digests but no prompts, raw logs or machine paths',async()=>{
  const root=mkdtempSync(join(tmpdir(),'hc-report-'));
  try{
    const d=workflow([{id:'one',type:'mock',mock:{output:'PRIVATE-LOG-DO-NOT-EXPORT'}}]);
    const {dir}=createRun(d,{cwd:root,home:join(root,'state')});
    await executeRun(dir);
    const r=evidenceReport(dir);assert.equal(r.status,'complete');assert.equal(r.steps[0].evidence.length,1);
    assert.equal(r.steps[0].evidence[0].receipt.sha256.length,64);
    assert.equal(r.steps[0].evidence[0].stdout.sha256.length,64);
    assert.ok(r.events.complete);
    assert.match(readFileSync(join(dir,'logs','one-1.log'),'utf8'),/PRIVATE-LOG/);
    const json=JSON.stringify(r);assert.doesNotMatch(json,/PRIVATE-LOG-DO-NOT-EXPORT/);
    assert.equal(json.includes(root),false);assert.equal(r.integration,null);
  }finally{rmSync(root,{recursive:true,force:true})}
});
test('pure mocks avoid Git worktree creation even in a real command chain',async()=>{
  const {spawnSync}=await import('node:child_process');
  const {mkdirSync,writeFileSync,existsSync}=await import('node:fs');
  const {read}=await import('../src/state.js');
  const root=mkdtempSync(join(tmpdir(),'hc-mock-fast-')),repo=join(root,'repo'),home=join(root,'state');
  try{
    mkdirSync(repo);writeFileSync(join(repo,'seed'),'fixture\n');
    function git(args){const x=spawnSync('git',args,{cwd:repo,encoding:'utf8'});assert.equal(x.status,0,x.stderr);}
    git(['init','-b','main']);git(['add','.']);git(['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-m','fixture']);
    const d=workflow([{id:'pure',type:'mock',mock:{output:'no filesystem operation'}},{id:'check',type:'shell',dependsOn:['pure'],writes:false,command:process.execPath,args:['-e','process.exit(0)']}]);
    const {dir}=createRun(d,{cwd:repo,home,allowExec:true});const res=await executeRun(dir,{allowExec:true});assert.equal(res.status,'complete');
    const state=read(dir);assert.equal(state.steps.pure.workspace,null);assert.ok(state.steps.check.workspace);
    assert.equal(existsSync(join(dir,'workspaces','pure-1')),false);
    const report=evidenceReport(dir);assert.equal(report.integration.verified,true);
  }finally{rmSync(root,{recursive:true,force:true})}
});
