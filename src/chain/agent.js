// One Claude Code session per call. The JSON stream gives context size, usage limits and the final answer.
import fs from 'node:fs';
import path from 'node:path';
import {runCommand} from '../adapter.js';

export const LIMIT=/hit your .*limit|usage limit|session limit|weekly limit|rate.?limit|limit reached|overloaded|\b(?:429|529)\b/i;

// Input and output price per million tokens, for sessions that end without reporting a cost. On purpose at or above
// current list prices, so that a spending cap stops early rather than late.
const PRICES=[[/haiku/i,1,5],[/sonnet/i,3,15],[/opus/i,5,25],[/./,10,50]];
/** Rough cost of one response in dollars. The stream's output count is a placeholder, so the length of the text counts too. */
function responseCost({model,usage:u,chars}){
  const [,input,output]=PRICES.find(([p])=>p.test(model||'unknown'));
  const read=(u.input_tokens??0)+(u.cache_creation_input_tokens??0)*2+(u.cache_read_input_tokens??0)*.1;
  return (read*input+Math.max(u.output_tokens??0,chars/3)*output)/1e6;
}

/** Reads new lines of a growing JSONL log. */
export class ClaudeStream{
  constructor(file,handoffAt){Object.assign(this,{file,handoffAt,offset:0,responses:new Map(),rest:Buffer.alloc(0),peak:0,output:0,seen:new Map(),texts:[],result:null,limit:null,overage:false,handoff:false,raw:''})}
  poll(){
    let fd;
    try{fd=fs.openSync(this.file,'r')}catch{return}
    try{
      const size=fs.fstatSync(fd).size;
      if(size<=this.offset)return;
      const buf=Buffer.alloc(size-this.offset),n=fs.readSync(fd,buf,0,buf.length,this.offset);
      this.offset+=n;
      const all=Buffer.concat([this.rest,buf.subarray(0,n)]),end=all.lastIndexOf(10);
      this.rest=all.subarray(end+1);
      if(end>=0)for(const line of all.subarray(0,end).toString('utf8').split('\n'))this.line(line);
    }finally{fs.closeSync(fd)}
  }
  finish(){this.poll();if(this.rest.length){this.line(this.rest.toString('utf8'));this.rest=Buffer.alloc(0)}}
  line(line){
    if(!line.trim())return;
    let e;try{e=JSON.parse(line)}catch{this.raw=(this.raw+line+'\n').slice(-2000);return}
    if(e.type==='result'){this.result=e;return}
    if(e.type==='assistant'&&e.message?.usage){ // helper sessions cost money too
      const old=this.responses.get(e.message.id),chars=(e.message.content??[]).reduce((n,c)=>n+(c.text??c.thinking??(c.input?JSON.stringify(c.input):'')).length,0);
      this.responses.set(e.message.id,{model:e.message.model,usage:e.message.usage,chars:(old?.chars??0)+chars});
    }
    if(e.type==='rate_limit_event'){
      const i=e.rate_limit_info??{};
      if(i.status==='rejected')this.limit={resetsAt:i.resetsAt};
      if(i.isUsingOverage)this.overage=true,this.limit={resetsAt:i.resetsAt};
      return;
    }
    if(e.parent_tool_use_id)return; // helper sessions have their own context
    if(e.type==='assistant'){
      const u=e.message?.usage;
      if(u){
        this.peak=Math.max(this.peak,(u.input_tokens??0)+(u.cache_read_input_tokens??0)+(u.cache_creation_input_tokens??0));
        this.seen.set(e.message.id,Math.max(this.seen.get(e.message.id)??0,u.output_tokens??0));
      }
      for(const c of e.message?.content??[])if(c.type==='text'&&c.text?.trim())this.texts=[...this.texts,c.text.trim()].slice(-6);
    }
    // Stop only after a tool has finished, so an edit is never cut in half.
    if(e.type==='user'&&this.peak>=this.handoffAt)this.handoff=true;
  }
  /** Claude Code reports the cost at the end. A session that was ended early did not, so its cost is estimated. */
  cost(){
    const reported=this.result?.total_cost_usd;
    if(reported>0)return {cost:reported,estimated:false};
    const cost=[...this.responses.values()].reduce((n,r)=>n+responseCost(r),0);
    return {cost,estimated:cost>0};
  }
}

const HELPER={description:'Reads long files or logs, or runs tests, and returns a short summary. Use it to keep that output out of your own context.',
  prompt:'Do only what is asked. Do not change files. Answer in at most 15 lines, with exact file:line references, test names and error text. Say so if you could not find or run something.',
  tools:['Bash','Read','Grep','Glob']};
/** Light sessions skip personal settings and unused tools, which are otherwise read again on every turn. Project settings still load. */
function startupArgs({startup,helper,readOnly}){
  const tools=['Bash','Read','Grep','Glob',...(readOnly?[]:['Edit','Write']),...(helper&&!readOnly?['Agent']:[])];
  return [...(startup==='light'?['--setting-sources','project,local','--tools',tools.join(',')]:[]),
    ...(helper&&!readOnly?['--agents',JSON.stringify({helper:{...HELPER,model:helper}})]:[]),
    ...(readOnly?['--disallowedTools','Edit','Write','NotebookEdit']:[])];
}

/** npm on Windows installs a script; find the program behind it. */
function claudeCommand(argv,env){
  if(process.platform!=='win32'||argv[0]!=='claude')return argv;
  const dirs=String(Object.entries(env).find(([k])=>k.toUpperCase()==='PATH')?.[1]??'').split(path.delimiter).filter(d=>path.isAbsolute(d));
  for(const d of dirs){
    if(fs.existsSync(path.join(d,'claude.exe')))return [path.join(d,'claude.exe'),...argv.slice(1)];
    const pkg=path.join(d,'node_modules','@anthropic-ai','claude-code');
    if(fs.existsSync(path.join(pkg,'bin','claude.exe')))return [path.join(pkg,'bin','claude.exe'),...argv.slice(1)];
    if(fs.existsSync(path.join(pkg,'cli.js')))return [process.execPath,path.join(pkg,'cli.js'),...argv.slice(1)];
  }
  return argv;
}

export async function runAgent({argv,model,effort,prompt,cwd,log,env,timeoutMs,handoffAt,readOnly,startup='light',helper=false,budget,shouldStop,onSpawn}){
  const stream=new ClaudeStream(log,handoffAt);
  const [command,...first]=claudeCommand(argv,env);
  const args=[...first,'-p','--model',model,'--effort',effort,'--strict-mcp-config','--dangerously-skip-permissions','--output-format','stream-json','--verbose',
    ...(budget===undefined?[]:['--max-budget-usd',budget.toFixed(4)]),
    ...startupArgs({startup,helper,readOnly})];
  let stopped=false;
  const done=await runCommand(command,args,{cwd,env,log,stderrLog:log+'.err',timeoutMs,input:prompt,onSpawn,
    shouldStop:()=>{stream.poll();stopped=shouldStop();return stopped||stream.handoff||stream.overage}});
  stream.finish();
  const err=fs.existsSync(log+'.err')?fs.readFileSync(log+'.err','utf8').slice(-2000):'';
  const answer=typeof stream.result?.result==='string'?stream.result.result:stream.texts.at(-1)??'';
  const ok=done.ok&&stream.result&&!stream.result.is_error;
  const message=(stream.result?.is_error?answer:'')||err.trim()||stream.raw.trim()||done.reason||'no result from the agent';
  let kind='error';
  if(ok)kind='done';
  else if(stopped)kind='stopped';
  else if(stream.result?.subtype==='error_max_budget_usd')kind='budget';
  else if(stream.limit||LIMIT.test(message))kind='limit';
  else if(stream.handoff)kind='handoff';
  else if(done.reason==='timeout')kind='timeout';
  const usage=stream.result?.usage;
  return {...stream.cost(),kind,answer,message:message.split('\n')[0].slice(0,300),notes:stream.texts.join('\n\n').slice(-4000),peak:stream.peak,
    output:usage?.output_tokens??[...stream.seen.values()].reduce((a,b)=>a+b,0),resetsAt:stream.limit?.resetsAt?stream.limit.resetsAt*1000:undefined};
}
