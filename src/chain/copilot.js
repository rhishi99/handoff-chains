// One GitHub Copilot CLI session per call. Its JSON lines give the answer, but no token counts, cost or limit reset time.
import fs from 'node:fs';
import {runCommand} from '../adapter.js';
import {LIMIT} from './agent.js';
import {CODEX_LIMIT,eachLine} from './codex.js';

const COPILOT_LIMIT=/quota|premium.request|AI.credits/i;

export async function runCopilot({argv,model,effort,prompt,cwd,log,env,timeoutMs,readOnly,shouldStop,onSpawn}){
  const [command,...first]=argv;
  // The built-in MCP server is GitHub's, which could change things there with the user's login.
  const args=[...first,'--allow-all-tools','--no-ask-user','--no-auto-update','--no-color','--disable-builtin-mcps','--model',model,'--output-format','json',
    ...(effort?['--reasoning-effort',effort]:[]),...(readOnly?['--deny-tool','write']:[])];
  let stopped=false;
  const done=await runCommand(command,args,{cwd,env,log,stderrLog:log+'.err',timeoutMs,input:prompt,onSpawn,shouldStop:()=>stopped=shouldStop()});
  let texts=[],completed=false,error='';
  eachLine(log,text=>{
    let e;try{e=JSON.parse(text)}catch{return}
    const content=e?.type==='assistant.message'?e.data?.content:null;
    if(typeof content==='string'&&content.trim())texts=[...texts,content.trim()].slice(-6);
    else if(e?.type==='result')completed=e.exitCode===0;
    else if(e?.type==='session.error')error=String(e.data?.message||e.data?.errorType||'unknown error');
  });
  const answer=texts.at(-1)??'';
  const err=fs.existsSync(log+'.err')?fs.readFileSync(log+'.err','utf8').slice(-2000).trim():'';
  let kind='error';
  if(done.ok&&completed&&answer)kind='done';
  else if(stopped)kind='stopped';
  else if(done.reason==='timeout')kind='timeout';
  else if([LIMIT,CODEX_LIMIT,COPILOT_LIMIT].some(p=>p.test(error+'\n'+err)))kind='limit'; // never judged by the answer or command output
  const message=error||err||done.reason||'no result from the agent';
  return {kind,answer,message:message.split('\n')[0].slice(0,300),notes:texts.join('\n\n').slice(-4000),peak:null,output:null,cost:null,estimated:false,resetsAt:undefined};
}
