// One agy (Antigravity CLI) session per call. Its output is plain text: no token counts, context size or limit reset time.
import fs from 'node:fs';
import {runCommand} from '../adapter.js';
import {LIMIT} from './agent.js';

const AGY_LIMIT=/\b429\b|quota|credit|exhaust|eligib|rate limit|resource_exhausted/i;
const read=(file,max)=>fs.existsSync(file)?fs.readFileSync(file,'utf8').replaceAll('\r\n','\n').slice(-max).trim():'';

export async function runAgy({argv,model,prompt,cwd,log,env,timeoutMs,shouldStop,onSpawn}){
  const [command,...first]=argv,file=log+'.prompt.md';
  fs.writeFileSync(file,prompt); // Windows limits the length of an argument
  const args=[...first,'--no-server','-p','Read the file "'+file+'" completely and carry out the instructions in it.','--model',model,'--dangerously-skip-permissions',
    // agy stops after 5 minutes unless told otherwise; one minute more than ours, so that our timer acts first.
    '--print-timeout',Math.ceil(timeoutMs/1000)+60+'s'];
  let stopped=false;
  // No input: standard input stays closed, otherwise agy can hang after it answers.
  const done=await runCommand(command,args,{cwd,env,log,stderrLog:log+'.err',timeoutMs,onSpawn,shouldStop:()=>stopped=shouldStop()});
  const answer=read(log,20000),err=read(log+'.err',2000);
  let kind='error';
  if(done.ok&&answer)kind='done';
  else if(stopped)kind='stopped';
  else if(done.reason==='timeout')kind='timeout';
  else if(done.reason?.startsWith('exit ')&&[LIMIT,AGY_LIMIT].some(p=>p.test(err+'\n'+answer.slice(-2000))))kind='limit';
  const message=err||answer||done.reason||'no output from the agent';
  return {kind,answer,message:message.split('\n')[0].slice(0,300),notes:answer.slice(-4000),peak:null,output:null,cost:null,estimated:false,resetsAt:undefined};
}
