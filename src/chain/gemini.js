// One Gemini CLI session per call. Its JSON lines give the answer and output tokens, but no context size, cost or limit reset time.
import fs from 'node:fs';
import {runCommand} from '../adapter.js';
import {LIMIT} from './agent.js';
import {CODEX_LIMIT,eachLine} from './codex.js';

const GEMINI_LIMIT=/RESOURCE_EXHAUSTED/i; // quota messages are matched by CODEX_LIMIT
const SIGN_IN='Opening authentication page in your browser';

export async function runGemini({argv,model,prompt,cwd,log,env,timeoutMs,shouldStop,onSpawn}){
  const [command,...first]=argv;
  const args=[...first,'--yolo','--skip-trust','--output-format','stream-json','--model',model];
  let stopped=false;
  const done=await runCommand(command,args,{cwd,env,log,stderrLog:log+'.err',timeoutMs,input:prompt,onSpawn,shouldStop:()=>stopped=shouldStop()});
  let texts=[],open='',completed=false,output=null,error='',signedOut=false;
  const close=()=>{if(open.trim())texts=[...texts,open.trim()].slice(-6);open=''};
  eachLine(log,text=>{
    let e;try{e=JSON.parse(text)}catch{signedOut||=text.includes(SIGN_IN);return}
    if(e?.type==='message'&&e.role==='assistant'&&typeof e.content==='string'){
      if(!e.delta)close();
      open+=e.content;
      if(!e.delta)close();
    }
    else if(['message','tool_use','tool_result'].includes(e?.type))close();
    else if(e?.type==='error'&&e.severity!=='warning')error=String(e.message??'');
    else if(e?.type==='result'){
      completed=e.status==='success';output=e.stats?.output_tokens??null;
      if(e.error)error=[e.error.type,e.error.message].filter(Boolean).join(': ');
    }
  });
  close();
  const answer=texts.at(-1)??'';
  const err=fs.existsSync(log+'.err')?fs.readFileSync(log+'.err','utf8').slice(-2000).trim():'';
  let kind='error',message=error||err||done.reason||'no result from the agent';
  if(done.ok&&completed&&answer)kind='done';
  else if(stopped)kind='stopped';
  else if(done.reason==='timeout')kind='timeout';
  else if(!done.ok&&(signedOut||err.includes(SIGN_IN)))message='Gemini CLI is not signed in; run gemini once and sign in';
  else if([LIMIT,CODEX_LIMIT,GEMINI_LIMIT].some(p=>p.test(error+'\n'+err)))kind='limit'; // never judged by the answer or command output
  return {kind,answer,message:message.split('\n')[0].slice(0,300),notes:texts.join('\n\n').slice(-4000),peak:null,output,cost:null,estimated:false,resetsAt:undefined};
}
