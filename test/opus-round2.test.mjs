import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {validateWorkflow} from '../src/config.js';
import {createRun,executeRun,retry} from '../src/engine.js';
import {git} from '../src/workspace.js';
import {runCommand} from '../src/adapter.js';
import {atomicJson} from '../src/state.js';
const root=path.resolve(import.meta.dirname,'..');
function fixture(t,repo=false){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hc-opus2-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const cwd=path.join(dir,'repo'),home=path.join(dir,'state');fs.mkdirSync(cwd);
 if(repo){git(cwd,['init','-q']);fs.writeFileSync(path.join(cwd,'seed.txt'),'original');git(cwd,['add','.']);git(cwd,['commit','-m','base'])}
 return {dir,cwd,home};
}
const cfg=steps=>validateWorkflow({version:1,name:'opus-two',steps});
const cmd=(code,gates=[])=>({id:'check',type:'shell',command:process.execPath,args:['-e',code],gates:gates.map(g=>({command:process.execPath,args:['-e',g]}))});
async function run(t,step){
 const f=fixture(t,true);const r=createRun(cfg([step]),{...f,allowExec:true});
 return {...f,run:r,s:await executeRun(r.dir,{allowExec:true})};
}
test('empty untracked directory cannot provide accepted-tree gate evidence',async t=>{
 const r=await run(t,cmd("require('fs').mkdirSync('out')",["if(!require('fs').existsSync('out'))process.exit(1)"]));
 assert.equal(r.s.status,'parked',JSON.stringify(r.s));assert.match(r.s.steps.check.reason,/Gate 1 failed/);
 assert.equal(fs.existsSync(path.join(r.run.dir,'integration','out')),false);
});
test('skip-worktree edit cannot provide accepted-tree gate evidence',async t=>{
 const r=await run(t,cmd("require('child_process').execFileSync('git',['update-index','--skip-worktree','seed.txt']);require('fs').writeFileSync('seed.txt','hidden')",["if(require('fs').readFileSync('seed.txt','utf8')!=='hidden')process.exit(1)"]));
 assert.equal(r.s.status,'parked',JSON.stringify(r.s));assert.match(r.s.steps.check.reason,/Gate 1 failed/);
 assert.equal(fs.readFileSync(path.join(r.run.dir,'integration','seed.txt'),'utf8'),'original');
});
test('atomic JSON rename retries one transient sharing violation then succeeds',t=>{
 const f=fixture(t),file=path.join(f.dir,'atomic.json');const original=fs.renameSync;let failures=0;
 fs.renameSync=(src,dst)=>{if(dst===file&&failures++===0){const e=Error('simulated sharing violation');e.code='EPERM';throw e}return original(src,dst)};
 try{atomicJson(file,{ok:true});assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),{ok:true});assert.equal(failures,2)}finally{fs.renameSync=original}
});
test('periodic checkpoint sharing failure cannot crash isolated controller or leave lock',t=>{
 const f=fixture(t);
 const code=`import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
 import {createRun,executeRun} from ${JSON.stringify(pathToFileURL(path.join(root,'src/engine.js')).href)};
 import {validateWorkflow} from ${JSON.stringify(pathToFileURL(path.join(root,'src/config.js')).href)};
 const d=validateWorkflow({name:'timer-guard',version:1,steps:[{id:'task',type:'mock',mock:{delayMs:2400}}]});
 const {dir}=createRun(d,{cwd:process.argv[1],home:process.argv[2]});
 const target=path.join(dir,'state.json'),orig=fs.renameSync;let faults=0;
 const p=executeRun(dir);
 setTimeout(()=>{fs.renameSync=(src,dst)=>{if(dst===target){faults++;const e=Error('simulated sharing violation');e.code='EPERM';throw e}return orig(src,dst)}},300);
 setTimeout(()=>{fs.renameSync=orig},1650);
 const s=await p;fs.renameSync=orig;
 assert.ok(faults>0,'periodic write fault not exercised');assert.equal(s.status,'complete');
 assert.equal(fs.existsSync(path.join(dir,'run.lock')),false);
 assert.match(fs.readFileSync(path.join(dir,'events.jsonl'),'utf8'),/checkpoint.periodic-failed/);
 console.log('PASS');`;
 const r=spawnSync(process.execPath,['--input-type=module','-e',code,f.cwd,f.home],{cwd:f.dir,encoding:'utf8',timeout:15000});
 assert.equal(r.status,0,r.error?.message??r.stderr+' '+r.stdout);assert.match(r.stdout,/PASS/);
});
test('Windows engine Git is not shadowed by a worktree git.exe',async t=>{
 if(process.platform!=='win32')return t.skip('Windows executable lookup');
 const system=path.join(process.env.SystemRoot??'C:\\Windows','System32','whoami.exe');
 const f=await run(t,cmd("require('fs').copyFileSync("+JSON.stringify(system)+",'git.exe')"));
 assert.equal(f.s.status,'complete',JSON.stringify(f.s));assert.ok(fs.existsSync(path.join(f.run.dir,'integration','git.exe')));
});
test('Windows bare native node resolves from absolute PATH instead of worktree node.exe',async t=>{
 if(process.platform!=='win32')return t.skip('Windows executable lookup');
 const f=fixture(t),system=path.join(process.env.SystemRoot??'C:\\Windows','System32','whoami.exe');
 fs.copyFileSync(system,path.join(f.cwd,'node.exe'));
 const log=path.join(f.dir,'native.log');
 const r=await runCommand('node',['-e','console.log("actual node")'],{cwd:f.cwd,log,timeoutMs:10000});
 assert.equal(r.ok,true,JSON.stringify(r));assert.match(fs.readFileSync(log,'utf8'),/actual node/);
});
test('retry reuses immutable saved definition, not edited YAML',async t=>{
 const f=fixture(t),d=cfg([{id:'task',type:'mock',mock:{failAttempts:20}}]);
 const r=createRun(d,{cwd:f.cwd,home:f.home});
 assert.equal((await executeRun(r.dir)).status,'parked');d.steps[0].mock.failAttempts=0;
 retry(r.dir,'task');const s=await executeRun(r.dir,{resume:true});
 assert.equal(s.status,'parked');assert.equal(s.steps.task.attempts,2);
});
