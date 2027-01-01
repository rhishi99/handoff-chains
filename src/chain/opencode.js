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

export async function runOpenCode({argv,model,effort,prompt,cwd,log,env,timeoutMs,handoffAt,shouldStop,onSpawn}){
  const stream=new OpenCodeStream(log,handoffAt);
  const [command,...first]=argv;
  const args=[...first,'run','--pure','--auto','--model',model,'--format','json',...(effort?['--variant',effort]:[])];
  let stopped=false;
  const done=await runCommand(command,args,{cwd,env,log,stderrLog:log+'.err',timeoutMs,input:prompt,onSpawn,
    shouldStop:()=>{stream.poll();stopped=shouldStop();return stopped||stream.handoff}});
  stream.finish();
  const answer=stream.texts.at(-1)??'';
  const err=fs.existsSync(log+'.err')?fs.readFileSync(log+'.err','utf8').slice(-2000).trim():'';
  let kind='error';
  if(done.ok&&!stream.error&&stream.finished&&answer)kind='done'; // the exit code can be 0 after an error
  else if(stopped)kind='stopped';
  else if(done.reason==='timeout')kind='timeout';
  else if([LIMIT,CODEX_LIMIT].some(p=>p.test(stream.error+'\n'+err)))kind='limit'; // never judged by the answer or command output
  else if(stream.handoff&&!stream.error)kind='handoff';
  const message=stream.error||err||done.reason||'no result from the agent';
  return {kind,answer,message:message.split('\n')[0].slice(0,300),notes:stream.texts.join('\n\n').slice(-4000),peak:stream.peak,output:stream.output,cost:null,estimated:false,resetsAt:undefined};
}
