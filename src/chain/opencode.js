// One OpenCode session per call. Its JSON lines give context size, output tokens and the answer, but no cost or limit reset time.
import fs from 'node:fs';
import {runCommand} from '../adapter.js';
import {ClaudeStream,LIMIT} from './agent.js';
import {CODEX_LIMIT} from './codex.js';

/** Reads new lines of the growing log with ClaudeStream's reader; only the events differ. */
class OpenCodeStream extends ClaudeStream{
  constructor(file,handoffAt){super(file,handoffAt);Object.assign(this,{finished:false,error:''})}
  line(line){
    let e;try{e=JSON.parse(line)}catch{return}
    const part=e?.part;
    if(e?.type==='text'&&typeof part?.text==='string'&&part.text.trim())this.texts=[...this.texts,part.text.trim()].slice(-6);
    else if(e?.type==='step_finish'){
      const t=part?.tokens??{};
      this.peak=Math.max(this.peak,(t.input??0)+(t.cache?.read??0)+(t.cache?.write??0));
      this.output+=(t.output??0)+(t.reasoning??0);
      this.finished=part?.reason==='stop';
      // The tools of this step have finished, so an edit is never cut in half.
      if(part?.reason==='tool-calls'&&this.peak>=this.handoffAt)this.handoff=true;
    }
    else if(e?.type==='error')this.error=String(e.error?.data?.message||e.error?.name||'unknown error');
  }
}

const isLimit=text=>[LIMIT,CODEX_LIMIT].some(p=>p.test(text));
/** At a usage limit OpenCode waits without a word in its events; only its own error log shows it. The limit that it is
    waiting for, if that is the last thing it reported and nothing at all came after it for ms. */
function waitingAtLimit(log,ms){
  const file=log+'.err',at=f=>fs.statSync(f,{throwIfNoEntry:false})?.mtimeMs??0;
  const last=at(file);
  if(!last||last<at(log)||Date.now()-last<ms)return '';
  const line=fs.readFileSync(file,'utf8').trim().split('\n').at(-1),error=/error\.error="((?:[^"\\]|\\.)*)/.exec(line)?.[1]??line;
  return isLimit(error)?error:'';
}

export async function runOpenCode({argv,model,effort,prompt,cwd,log,env,timeoutMs,handoffAt,shouldStop,onSpawn,stallMs=120000}){
  const stream=new OpenCodeStream(log,handoffAt);
  const [command,...first]=argv;
  const args=[...first,'run','--print-logs','--log-level','ERROR','--pure','--auto','--model',model,'--format','json',...(effort?['--variant',effort]:[])];
  let stopped=false,waiting='';
  const done=await runCommand(command,args,{cwd,env,log,stderrLog:log+'.err',timeoutMs,input:prompt,onSpawn,
    shouldStop:()=>{stream.poll();stopped=shouldStop();return stopped||stream.handoff||!!(waiting=waitingAtLimit(log,stallMs))}});
  stream.finish();
  if(done.reason==='timeout')waiting||=waitingAtLimit(log,0);
  const answer=stream.texts.at(-1)??'';
  const err=fs.existsSync(log+'.err')?fs.readFileSync(log+'.err','utf8').slice(-2000).trim():'';
  let kind='error';
  if(done.ok&&!stream.error&&stream.finished&&answer)kind='done'; // the exit code can be 0 after an error
  else if(stopped)kind='stopped';
  else if(waiting)kind='limit';
  else if(done.reason==='timeout')kind='timeout';
  else if(stream.handoff&&!stream.error)kind='handoff'; // before the limit: the error log can hold one it got past
  else if(isLimit(stream.error+'\n'+err))kind='limit'; // never judged by the answer or command output
  const message=waiting||stream.error||err||done.reason||'no result from the agent';
  return {kind,answer,message:message.split('\n')[0].slice(0,300),notes:stream.texts.join('\n\n').slice(-4000),peak:stream.peak,output:stream.output,cost:null,estimated:false,resetsAt:undefined};
}
