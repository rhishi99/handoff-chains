import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {initFolder,loadConfig,readBriefs} from './briefs.js';
import {parseUntil,readState,runChain,stateDir} from './runner.js';
import {pushUrls} from './push.js';
import {reportText,summary} from './report.js';

export const chainUsage=`Chains (a folder of briefs):
  handoff-chains init <folder>
  handoff-chains check <folder> [--repo <path>]
  handoff-chains run <folder> --allow-agent [--until 08:00] [--worktree <path>] [--repo <path>] [--detach] [--json]
  handoff-chains status <folder> [--json]
  handoff-chains stop <folder>
Run the same command again to continue. Each chain commits to its own branch and worktree.
With push: origin in chain.yaml, which init sets when an origin remote exists, it also saves that branch
to the remote after every task. Set push: false to keep every branch on this computer. It never pushes the default branch.`;

/** True when the command is about a chain folder rather than a workflow file or run ID. */
export function isChainCommand([cmd,...rest]){
  if(['init','check'].includes(cmd))return true;
  const target=rest.find(x=>!x.startsWith('-'));
  return ['run','status','stop'].includes(cmd)&&!!target&&fs.existsSync(path.join(target,'chain.yaml'));
}

export async function chainCommand(raw){
  const [cmd,...rest]=raw,flags={},pos=[];
  const allowed=cmd==='run'?['--allow-agent','--detach','--json','--until','--worktree','--repo']:cmd==='check'?['--repo']:cmd==='status'?['--json']:[];
  for(let i=0;i<rest.length;i++){
    const x=rest[i];
    if(!x.startsWith('-')){pos.push(x);continue}
    if(!allowed.includes(x))throw new Error('Unknown option '+x+' for '+cmd);
    if(['--until','--worktree','--repo'].includes(x)){if(!rest[i+1]||rest[i+1].startsWith('--'))throw new Error(x+' needs a value');flags[x.slice(2)]=rest[++i]}
    else flags[x.slice(2)]=true;
  }
  if(pos.length!==1)throw new Error(cmd+' needs one folder');
  const folder=path.resolve(pos[0]);
  if(cmd==='init'){initFolder(folder);console.log('Created '+folder+'\nWrite one brief per task (rename 01-example.md.txt to 01-example.md to start), then: handoff-chains check '+pos[0]);return}
  if(cmd==='check'){
    const config=loadConfig(folder),{briefs,errors}=readBriefs(folder,config);
    if(config.push)try{pushUrls(path.resolve(flags.repo??folder),config.push)}catch(e){errors.push(e.message)}
    for(const b of briefs)console.log('ok   '+b.name+'  '+b.commit);
    for(const e of errors)console.log('BAD  '+e);
    if(errors.length||!briefs.length)process.exitCode=1;
    if(!briefs.length&&!errors.length)console.log('No briefs yet');
    return;
  }
  if(cmd==='stop'){fs.writeFileSync(path.join(folder,'STOP'),'stop\n');console.log('Stop requested. Remove '+path.join(folder,'STOP')+' before the next run.');return}
  if(cmd==='status'){
    const s=readState(folder);
    if(!s)console.log(flags.json?JSON.stringify({status:'not-started'},null,2):'Not started');else console.log(flags.json?JSON.stringify(summary(s),null,2):reportText(s,loadConfig(folder)));
    return;
  }
  if(!flags['allow-agent'])throw new Error('run starts the agent (claude, codex, opencode, copilot, gemini or agy) with permission checks off, and runs the commands in chain.yaml. Add --allow-agent if you trust this folder and repository');
  if(fs.existsSync(path.join(folder,'STOP')))throw new Error('Remove '+path.join(folder,'STOP')+' first');
  const until=flags.until?parseUntil(flags.until):undefined;
  if(flags.detach){
    const config=loadConfig(folder),{errors}=readBriefs(folder,config);
    if(errors.length)throw new Error('Fix these briefs first:\n  '+errors.join('\n  '));
    if(config.push)pushUrls(path.resolve(flags.repo??folder),config.push);
    fs.mkdirSync(stateDir(folder),{recursive:true});fs.writeFileSync(path.join(stateDir(folder),'.gitignore'),'*\n');
    const log=path.join(stateDir(folder),'runner.log'),fd=fs.openSync(log,'a');
    const args=raw.filter(x=>x!=='--detach'),at=args.indexOf('--until');
    if(at>=0)args[at+1]=new Date(until).toISOString();
    const child=spawn(process.execPath,[fileURLToPath(new URL('../../bin/handoff-chains.js',import.meta.url)),...args],{detached:true,windowsHide:true,shell:false,stdio:['ignore',fd,fd]});
    child.unref();fs.closeSync(fd);
    console.log('Running in the background, process '+child.pid+'\nLog: '+log+'\nReport: '+path.join(stateDir(folder),'REPORT.md'));return;
  }
  const abort=new AbortController(),halt=()=>abort.abort();
  process.once('SIGINT',halt);process.once('SIGTERM',halt);
  try{
    const s=await runChain(folder,{repo:flags.repo,worktree:flags.worktree,until,signal:abort.signal,quiet:flags.json});
    const t=summary(s);
    if(flags.json)console.log(JSON.stringify(t,null,2));else console.log('Report: '+path.join(stateDir(folder),'REPORT.md'));
    if(t.status!=='complete'||t.parked||t.blocked||t.pending)process.exitCode=1;
  }finally{process.removeListener('SIGINT',halt);process.removeListener('SIGTERM',halt)}
}
