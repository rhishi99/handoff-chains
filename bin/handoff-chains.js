#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {loadWorkflow} from '../src/config.js';
import {doctor,discoverFreeOpenCode} from '../src/model-discovery.js';
import {previewPlan,planMermaid} from '../src/plan.js';
import {evidenceReport} from '../src/report.js';
import {storeDir,runDir,read,safeStepId} from '../src/state.js';
import {createRun,executeRun,inspect,approve,retry,stop,expandWorkflow,requiredPermissions} from '../src/engine.js';
import {chainCommand,chainUsage,isChainCommand} from '../src/chain/cli.js';
const require=createRequire(import.meta.url);
const usage=`Handoff Chains ${require('../package.json').version}
${chainUsage}

Workflow files (YAML graph):
  handoff-chains doctor [--free] [--json]
  handoff-chains models --free [--prefer <provider/model>] [--json]
  handoff-chains validate <chain.yaml> [--json]
  handoff-chains plan <chain.yaml> [--json|--mermaid]
  handoff-chains report <run-id> [--repo <git-root>] [--home <state-dir>] [--json]
  handoff-chains run <chain.yaml> [--allow-exec] [--allow-agent] [--repo <git-root>] [--home <state-dir>] [--json]
  handoff-chains resume <run-id> [--allow-exec] [--allow-agent] [--repo <git-root>] [--home <state-dir>] [--json]
  handoff-chains status [run-id] [--repo <git-root>] [--home <state-dir>] [--json]
  handoff-chains approve <run-id> <step-id> [--repo <git-root>] [--home <state-dir>]
  handoff-chains retry <run-id> <step-id> [--repo <git-root>] [--home <state-dir>]
  handoff-chains stop <run-id> [--repo <git-root>] [--home <state-dir>]
  handoff-chains logs <run-id> <step-id> [--repo <git-root>] [--home <state-dir>]
  handoff-chains events <run-id> [--repo <git-root>] [--home <state-dir>]
  handoff-chains --version
State defaults to .chains/ in the working directory. The older workflow engine does not push or publish.
Chains push their own branches only when chain.yaml sets a remote, which init does when origin exists.
Trusted workflows only. External commands and agents require explicit grants.`;
function parse(args) {
  const flags={},pos=[];
  for(let i=0;i<args.length;i++){
    const x=args[i];
    if(['--allow-exec','--allow-agent','--json','--free','--mermaid'].includes(x))flags[{'--allow-exec':'allowExec','--allow-agent':'allowAgent','--json':'json','--free':'free','--mermaid':'mermaid'}[x]]=true;
    else if(['--home','--repo','--prefer'].includes(x)){if(!args[i+1]||args[i+1].startsWith('--'))throw new Error(x+' needs a value');flags[x.slice(2)]=args[++i]}
    else if(x.startsWith('-'))throw new Error('Unknown option '+x);
    else pos.push(x);
  }
  return {flags,pos};
}
function output(value,json=false){
  if(json){console.log(JSON.stringify(value,null,2));return}
  if(Array.isArray(value)){for(const v of value)console.log(v.id+'  '+v.status);return}
  if(value.id)console.log(value.id+'  '+value.status+(value.attempts!==undefined?'  attempts='+value.attempts:''));
  else if(value.valid)console.log('Valid: '+value.name+' ('+value.steps+' steps)');
  if(value.needsAttention?.length)console.log('Needs attention: '+value.needsAttention.join(', '));
  if(value.steps&&typeof value.steps==='object')for(const [id,s] of Object.entries(value.steps)){console.log('  '+id.padEnd(24)+' '+s.status+(s.reason?' — '+s.reason:''));if(s.status==='waiting-approval'&&s.approval)console.log('    workflow '+s.approval.definitionDigest+' / integration '+(s.approval.integrationHead??'none'));}
  if(value.repo?.head)console.log('Accepted integration commit: '+value.repo.head);
}
async function withStopSignals(dir,fn){
  const halt=()=>{try{stop(dir)}catch{}};
  process.once('SIGINT',halt);process.once('SIGTERM',halt);
  try{return await fn()}finally{process.removeListener('SIGINT',halt);process.removeListener('SIGTERM',halt)}
}
async function main(){
  const raw=process.argv.slice(2);
  if(!raw.length||raw.includes('--help')||raw.includes('-h')){console.log(usage);return}
  if(raw.length===1&&raw[0]==='--version'){console.log(require('../package.json').version);return}
  if(isChainCommand(raw))return await chainCommand(raw);
  const {flags,pos:[cmd,...params]}=parse(raw);
  const allowed={doctor:0,models:0,validate:1,plan:1,report:1,run:1,resume:1,approve:2,retry:2,stop:1,logs:2,events:1};
  if(cmd==='status'&&params.length>1||cmd!=='status'&&allowed[cmd]!==params.length)throw new Error('Invalid command or arguments; see --help');
  if(flags.mermaid&&cmd!=='plan')throw new Error('--mermaid is only for plan');
  if((flags.free||flags.prefer)&&!['doctor','models'].includes(cmd))throw new Error('--free and --prefer are only for discovery');
  if(flags.prefer&&!flags.free)throw new Error('--prefer requires --free');
  if(cmd==='doctor'){
    const report=await doctor({free:flags.free,preferred:flags.prefer});
    if(flags.json)console.log(JSON.stringify(report,null,2));
    else{
      console.log('Node '+report.node+' ('+report.platform+')');
      console.log(report.git.available?report.git.version:'Git unavailable');
      console.log(report.opencode.available?'OpenCode '+report.opencode.version:'OpenCode not installed');
      if(report.freeDiscovery)console.log(JSON.stringify(report.freeDiscovery,null,2));
      else console.log('Free model pricing not checked (use doctor --free).');
    }
    if(report.freeDiscovery?.error)process.exitCode=1;
    return;
  }
  if(cmd==='models'){
    if(!flags.free)throw new Error('Use models --free; this tool never selects a paid fallback.');
    const r=await discoverFreeOpenCode({preferred:flags.prefer});
    if(flags.json)console.log(JSON.stringify(r,null,2));
    else{console.log(r.models.join('\n'));console.log('Selected: '+r.selected);console.log(r.scope);}
    return;
  }
  const cwd=path.resolve(flags.repo??process.cwd()), home=storeDir(cwd,flags.home);
  if(flags.repo&&!['run','resume','status','approve','retry','stop','logs','events','report'].includes(cmd))throw new Error('--repo is only available for run and run-ID commands');
  if(cmd==='plan'){
    const p=previewPlan(loadWorkflow(path.resolve(params[0])));
    if(flags.mermaid)process.stdout.write(planMermaid(p));
    else if(flags.json)console.log(JSON.stringify(p,null,2));
    else{console.log(p.name+' / '+p.steps.length+' steps / max parallel '+p.maxParallel);p.waves.forEach((wave,i)=>console.log('Wave '+(i+1)+': '+wave.join(', ')));console.log(p.note);}
    return;
  }
  if(cmd==='validate'){
    const c=expandWorkflow(loadWorkflow(path.resolve(params[0])));
    output({valid:true,name:c.name,steps:c.steps.length,permissions:requiredPermissions(c)},flags.json);return;
  }
  if(cmd==='run'){
    const c=loadWorkflow(path.resolve(params[0]));
    const {dir,state}=createRun(c,{...flags,home,cwd});
    if(!flags.json){console.error('Run ID: '+state.id);console.error('State directory: '+home+' (reuse --home or --repo on follow-up commands)')}
    const res=await withStopSignals(dir,()=>executeRun(dir,flags));output(res,flags.json);
    if((res.status!=='complete'&&res.status!=='waiting-approval')||res.needsAttention?.length)process.exitCode=1;
    return;
  }
  if(cmd==='status'&&!params.length){
    const ids=fs.existsSync(home)?fs.readdirSync(home,{withFileTypes:true}).filter(d=>d.isDirectory()&&!d.isSymbolicLink()).map(d=>d.name):[];
    output(ids.flatMap(id=>{try{return [inspect(runDir(home,id))]}catch{return []}}),flags.json);return;
  }
  const dir=runDir(home,params[0]);
  if(!fs.existsSync(path.join(dir,'state.json')))throw new Error('Unknown run ID '+params[0]);
  if(cmd==='report'){
    const r=evidenceReport(dir);
    if(flags.json)console.log(JSON.stringify(r,null,2));
    else{console.log(r.runId+' '+r.status+' attempts='+r.attempts);for(const step of r.steps)console.log(step.id+' '+step.status+' gates='+step.gateResults.length);if(r.integration)console.log('Accepted integration: '+r.integration.acceptedHead+' / verified '+r.integration.verified);console.log(r.note);}
    return;
  }
  if(cmd==='resume'){
    const res=await withStopSignals(dir,()=>executeRun(dir,{...flags,resume:true}));output(res,flags.json);
    if((res.status!=='complete'&&res.status!=='waiting-approval')||res.needsAttention?.length)process.exitCode=1;
  }else if(cmd==='status')output(inspect(dir),flags.json);
  else if(cmd==='approve')output(approve(dir,params[1]),flags.json);
  else if(cmd==='retry')output(retry(dir,params[1]),flags.json);
  else if(cmd==='stop')output(stop(dir),flags.json);
  else if(cmd==='events')process.stdout.write(fs.readFileSync(path.join(dir,'events.jsonl'),'utf8'));
  else if(cmd==='logs'){
    const id=safeStepId(params[1]), s=read(dir).steps[id];
    if(!s)throw new Error('Unknown step '+id);
    const files=fs.readdirSync(path.join(dir,'logs'),{withFileTypes:true}).filter(f=>f.isFile()&&f.name.startsWith(id+'-')&&/^\d+(?:-stderr|(?:-combined)?-gate-\d+)?\.log$/.test(f.name.slice(id.length+1))).map(f=>f.name).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
    for(const f of files){console.log('--- '+f+' ---');process.stdout.write(fs.readFileSync(path.join(dir,'logs',f),'utf8'))}
  }
}
main().catch(e=>{console.error('Error: '+e.message);process.exitCode=1});
