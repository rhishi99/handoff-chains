#!/usr/bin/env node
/**
 * Independent install-and-run release check. All Git and workflow writes are to
 * an isolated temporary directory. No agent, paid API, remote push, or deploy.
 * npm may fetch the pinned runtime dependency from its configured registry.
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveInvocation} from '../src/platform.js';

const repo=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const projectVersion=JSON.parse(readFileSync(join(repo,'package.json'),'utf8')).version;
const tmp=mkdtempSync(join(tmpdir(),'handoff-chains-release-check-'));
const npm='npm';
const env={...process.env,npm_config_cache:join(tmp,'npm-cache'),npm_config_ignore_scripts:'true'};
function cmd(program,args,{cwd=tmp,expected=0}={}){
  const resolved=resolveInvocation(program,args,{cwd,env});
  const r=spawnSync(resolved.command,resolved.args,{cwd,env,shell:false,encoding:'utf8',timeout:180000,maxBuffer:16*1024*1024});
  if(r.error)throw r.error;
  assert.equal(r.status,expected,program+' '+args.join(' ')+'\n'+r.stderr+'\n'+r.stdout);
  return r.stdout;
}
const json=(file,obj)=>writeFileSync(file,JSON.stringify(obj,null,2)+'\n');
const node=(code)=>({command:'node',args:['-e',code]});
const verify=(file,expected)=>node(`if(require('fs').readFileSync(${JSON.stringify(file)},'utf8')!==${JSON.stringify(expected)})process.exit(1)`);
const write=(file,value)=>node(`require('fs').writeFileSync(${JSON.stringify(file)},${JSON.stringify(value)})`);
try {
  const pack=JSON.parse(cmd(npm,['pack','--ignore-scripts','--json','--pack-destination',tmp],{cwd:repo}))[0];
  const install=join(tmp,'install');
  mkdirSync(install);
  cmd(npm,['install','--prefix',install,'--ignore-scripts','--no-audit','--no-fund',join(tmp,pack.filename)],{});
  const installed=join(install,'node_modules','handoff-chains','bin','handoff-chains.js');
  const cli=(args,expected=0)=>cmd(process.execPath,[installed,...args],{expected});
  assert.equal(cli(['--version']).trim(),projectVersion);
  const fixture=join(tmp,'fixture'), home=join(tmp,'state');
  mkdirSync(join(fixture,'src'),{recursive:true});mkdirSync(join(fixture,'docs'));
  writeFileSync(join(fixture,'src/value.txt'),'before\n');writeFileSync(join(fixture,'docs/notes.txt'),'draft\n');
  const workflow={version:1,name:'parallel-release',maxParallel:2,budget:{maxAttempts:12,timeoutMs:180000},steps:[
    {id:'plan',type:'mock',mock:{output:'plan confirmed'}},
    {id:'backend',type:'shell',dependsOn:['plan'],scope:['src/**'],...write('src/value.txt','42\n'),gates:[verify('src/value.txt','42\n')]},
    {id:'docs',type:'shell',dependsOn:['plan'],scope:['docs/**'],...write('docs/notes.txt','ready\n'),gates:[verify('docs/notes.txt','ready\n')]},
    {id:'join',type:'shell',dependsOn:['backend','docs'],writes:false,...node("const f=require('fs');if(f.readFileSync('src/value.txt','utf8')!=='42\\n'||f.readFileSync('docs/notes.txt','utf8')!=='ready\\n')process.exit(1);console.log('BOTH LANES VERIFIED')")},
    {id:'owner',type:'approval',dependsOn:['join']},
    {id:'release',type:'shell',dependsOn:['owner'],scope:['docs/**'],...write('docs/result.txt','VERIFIED RELEASE\n'),gates:[verify('docs/result.txt','VERIFIED RELEASE\n')]}
  ]};
  const blocked={version:1,name:'failure-chain',steps:[
    {id:'bad',type:'mock',maxAttempts:2,mock:{failAttempts:5}},
    {id:'dependent',type:'mock',dependsOn:['bad'],mock:{output:'MUST NOT EXECUTE'}},
    {id:'independent',type:'mock',mock:{output:'INDEPENDENT COMPLETED'}}
  ]};
  const scope={version:1,name:'scope-boundary',steps:[
    {id:'bad',type:'shell',scope:['src/**'],...write('docs/notes.txt','UNAUTHORIZED\n')},
    {id:'dependent',type:'mock',dependsOn:['bad']}
  ]};
  for(const [file,definition] of Object.entries({workflow,blocked,scope}))json(join(fixture,file+'.json'),definition);
  cmd('git',['init','-b','main'],{cwd:fixture});
  cmd('git',['add','.'],{cwd:fixture});
  cmd('git',['-c','user.name=Package smoke','-c','user.email=smoke@localhost','commit','-m','Synthetic fixture'],{cwd:fixture});
  const base=cmd('git',['rev-parse','HEAD'],{cwd:fixture}).trim();
  const val=JSON.parse(cli(['validate',join(fixture,'workflow.json'),'--json']));
  assert.equal(val.valid,true);assert.equal(val.steps,6);
  const plan=JSON.parse(cli(['plan',join(fixture,'workflow.json'),'--json']));assert.equal(plan.steps.length,6);assert.equal(plan.waves.length,5);
  const run=(file,expected,execute=true)=>JSON.parse(cli(['run',join(fixture,file+'.json'),'--repo',fixture,'--home',home,...(execute?['--allow-exec']:[]),'--json'],expected));
  const wait=run('workflow',0);
  assert.equal(wait.status,'waiting-approval');assert.equal(wait.steps.owner.status,'waiting-approval');assert.equal(wait.steps.release.status,'pending');
  cli(['approve',wait.id,'owner','--home',home]);
  const complete=JSON.parse(cli(['resume',wait.id,'--home',home,'--allow-exec','--json']));
  assert.equal(complete.status,'complete');assert.ok(Object.values(complete.steps).every(x=>x.status==='complete'));
  const integration=join(home,complete.id,'integration');
  assert.equal(readFileSync(join(integration,'src/value.txt'),'utf8'),'42\n');
  assert.equal(readFileSync(join(integration,'docs/notes.txt'),'utf8'),'ready\n');
  assert.equal(readFileSync(join(integration,'docs/result.txt'),'utf8'),'VERIFIED RELEASE\n');
  assert.match(cli(['logs',wait.id,'join','--home',home]),/BOTH LANES VERIFIED/);
  const proof=JSON.parse(cli(['report',wait.id,'--home',home,'--json']));assert.equal(proof.integration.verified,true);assert.equal(proof.steps.length,6);assert.equal(JSON.stringify(proof).includes(tmp),false);
  const failure=run('blocked',1,false);
  assert.equal(failure.steps.bad.status,'parked');assert.equal(failure.steps.dependent.status,'blocked');assert.equal(failure.steps.independent.status,'complete');
  const unauthorized=run('scope',1);
  assert.equal(unauthorized.steps.bad.status,'parked');assert.equal(unauthorized.steps.dependent.status,'blocked');
  assert.match(unauthorized.steps.bad.reason,/scope violation/i);
  assert.equal(cmd('git',['rev-parse','HEAD'],{cwd:fixture}).trim(),base);
  assert.equal(cmd('git',['status','--short'],{cwd:fixture}).trim(),'');
  assert.equal(readFileSync(join(fixture,'src/value.txt'),'utf8'),'before\n');
  assert.equal(readFileSync(join(fixture,'docs/notes.txt'),'utf8'),'draft\n');
  console.log(JSON.stringify({package:pack.filename,version:cli(['--version']).trim(),status:'PASS',checks:['fresh package install','schema validation','parallel worktrees and joined proof','manual approval then resume','dependency failure parks and blocks','independent task completes','scope violation parks','source checkout unmodified'],acceptedTree:complete.repo.head},null,2));
} finally {rmSync(tmp,{recursive:true,force:true});}
