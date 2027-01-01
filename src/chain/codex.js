// One Codex CLI session per call. Its JSON lines give the answer and output tokens, but no context size, cost or limit reset time.
import fs from 'node:fs';
import {runCommand} from '../adapter.js';
import {LIMIT} from './agent.js';

export const CODEX_LIMIT=/\b429\b|quota|usage_limit|too many requests/i;
const MAX_LINE=16*1024*1024;

/** The log can be larger than one string may be, so it is read in pieces. A line over MAX_LINE is cut and then skipped. */
export function eachLine(file,line){
  const fd=fs.openSync(file,'r'),buf=Buffer.alloc(1<<20);
  let parts=[],size=0;
  const keep=piece=>{if(size<MAX_LINE){parts.push(Buffer.from(piece));size+=piece.length}};
  const end=()=>{line(Buffer.concat(parts).toString('utf8'));parts=[];size=0};
  try{
    for(let n;(n=fs.readSync(fd,buf,0,buf.length,null))>0;){
      const data=buf.subarray(0,n);
      let from=0;
      for(let at;(at=data.indexOf(10,from))>=0;from=at+1){keep(data.subarray(from,at));end()}
      keep(data.subarray(from));
    }
    end();
  }finally{fs.closeSync(fd)}
}

export async function runCodex({argv,model,effort,prompt,cwd,log,env,timeoutMs,shouldStop,onSpawn}){
  const [command,...first]=argv;
  const args=[...first,'exec','--json','--ephemeral','--skip-git-repo-check','--dangerously-bypass-approvals-and-sandbox','-m',model,'-c','model_reasoning_effort='+effort,'-'];
  let stopped=false;
  const done=await runCommand(command,args,{cwd,env,log,stderrLog:log+'.err',timeoutMs,input:prompt,onSpawn,shouldStop:()=>stopped=shouldStop()});
  let texts=[],final='',completed=false,output=null,error='';
  eachLine(log,text=>{
    let e;try{e=JSON.parse(text)}catch{return}
    const item=e?.type==='item.completed'?e.item:null;
    if(item?.type==='agent_message'&&typeof item.text==='string'&&item.text.trim()){
      texts=[...texts,item.text.trim()].slice(-6);
      if(item.phase==='final_answer')final=item.text.trim();
    }
    else if(e?.type==='turn.completed'){completed=true;output=e.usage?.output_tokens??null}
    else if(e?.type==='error')error=String(e.message??'');
    else if(e?.type==='turn.failed')error=String(e.error?.message??'');
  });
  const answer=final||(texts.at(-1)??'');
  const err=fs.existsSync(log+'.err')?fs.readFileSync(log+'.err','utf8').slice(-2000).trim():'';
  let kind='error';
  if(done.ok&&completed&&answer)kind='done';
  else if(stopped)kind='stopped';
  else if(done.reason==='timeout')kind='timeout';
  else if([LIMIT,CODEX_LIMIT].some(p=>p.test(error+'\n'+err)))kind='limit'; // never judged by the answer or command output
  const message=error||err||done.reason||'no result from the agent';
  return {kind,answer,message:message.split('\n')[0].slice(0,300),notes:texts.join('\n\n').slice(-4000),peak:null,output,cost:null,estimated:false,resetsAt:undefined};
}
