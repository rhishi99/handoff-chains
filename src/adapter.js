import fs from 'node:fs';
import { spawn } from 'node:child_process';
import {resolveInvocation,terminateWindowsTree} from './platform.js';

const envKeys=new Set(['PATH','HOME','USERPROFILE','USERNAME','USER','LOGNAME','SYSTEMROOT','WINDIR','SYSTEMDRIVE','COMSPEC','APPDATA','LOCALAPPDATA','TEMP','TMP','TMPDIR','LANG','LC_ALL','LC_CTYPE','TERM','PATHEXT','XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_CACHE_HOME','SSL_CERT_FILE','SSL_CERT_DIR','NODE_EXTRA_CA_CERTS']);
export function childEnvironment(source=process.env) {
  return Object.fromEntries(Object.entries(source).filter(([key])=>envKeys.has(key.toUpperCase())&&typeof source[key]==='string'));
}
export function agentArgv(step,cwd) {
  if(step.provider==='opencode')return {command:process.env.HANDOFF_CHAINS_OPENCODE_BIN||'opencode',args:['--pure','run','--model',step.model,'--format','json','--dir',cwd,step.prompt]};
  if(step.provider==='command')return {command:step.command,args:[...step.args,step.prompt]};
  throw new Error('Unknown executable agent provider');
}

function terminate(child,signal){
  if(!child.pid)return;
  try { if(process.platform!=='win32')process.kill(-child.pid,signal); else terminateWindowsTree(child,signal) } catch {}
}
export async function runCommand(command,args,{cwd,log,stderrLog,timeoutMs,shouldStop=()=>false,env=childEnvironment(),input,onSpawn}){
  return await new Promise(resolve=>{
    const fd=fs.openSync(log,'a',0o600);
    let errFd=fd;
    try{if(stderrLog)errFd=fs.openSync(stderrLog,'a',0o600)}catch(e){fs.closeSync(fd);throw e}
    let child,result,deadline,poll,killTimer,settled=false,closed=null,killSent=false;
    const posix=process.platform!=='win32';
    function groupAlive(){
      if(!posix||!child?.pid)return false;
      try{process.kill(-child.pid,0);return true}catch(e){return e.code==='EPERM'}
    }
    function settle(code,signal,error){
      if(settled)return; settled=true;
      clearTimeout(deadline);clearInterval(poll);clearTimeout(killTimer);
      fs.closeSync(fd);if(errFd!==fd)fs.closeSync(errFd);
      resolve({ok:!result&&!error&&code===0,exitCode:code,signal,reason:result??error??(code===0?null:'exit '+code)});
    }
    function finish(code,signal,error){
      closed={code,signal,error};
      // A normal leader exit is not a receipt if a same-group descendant is still
      // running. It may mutate the tree during scope/gates/landing. Fail closed
      // and preserve group TERM/KILL cleanup before resolving to the scheduler.
      if(posix&&!killSent&&groupAlive()){
        if(!result)abort('process group remains active after command exit');
        return;
      }
      settle(code,signal,error);
    }
    function abort(reason){
      if(result||settled)return;result=reason;terminate(child,'SIGTERM');
      killTimer=setTimeout(()=>{
        killSent=true;terminate(child,'SIGKILL');
        if(closed)settle(closed.code,closed.signal,closed.error);
      },500);
    }
    try{
      const resolved=resolveInvocation(command,args,{cwd,env});
      child=spawn(resolved.command,resolved.args,{cwd,env,stdio:[input===undefined?'ignore':'pipe',fd,errFd],shell:false,detached:posix,windowsHide:true});
      if(child.pid)onSpawn?.(child.pid);
      // A child may exit before reading its whole prompt; its exit code tells the story.
      if(input!==undefined){child.stdin.on('error',()=>{});child.stdin.end(input)}
      child.on('error',e=>finish(null,null,'launch failed: '+e.message));
      child.on('close',(code,signal)=>finish(code,signal));
    }catch(e){finish(null,null,'launch failed: '+e.message);return}
    deadline=setTimeout(()=>abort('timeout'),timeoutMs);
    poll=setInterval(()=>{
      if(shouldStop())abort('stopped');
      if(closed&&result&&posix&&!groupAlive())settle(closed.code,closed.signal,closed.error);
    },50);
  });
}

export async function runMock(step,attempt,{timeoutMs,shouldStop,log}) {
  const config=step.mock??{delayMs:0,failAttempts:0,output:'mock completed'};
  const started=Date.now();
  while(Date.now()-started<config.delayMs){
    if(shouldStop())return {ok:false,exitCode:null,reason:'stopped'};
    if(Date.now()-started>=timeoutMs)return {ok:false,exitCode:null,reason:'timeout'};
    await new Promise(r=>setTimeout(r,Math.min(20,config.delayMs)));
  }
  fs.appendFileSync(log,config.output+'\n',{mode:0o600});
  return attempt<=config.failAttempts?{ok:false,exitCode:1,reason:'mock failure'}:{ok:true,exitCode:0,reason:null};
}

// OpenCode headless output is JSONL. A zero exit or empty output is not an acceptance receipt.
export function verifyOpenCode(log) {
  const size=fs.statSync(log).size;
  if(size<1||size>16*1024*1024)throw new Error('OpenCode output missing or too large to verify');
  const lines=fs.readFileSync(log,'utf8').split(/\r?\n/).filter(x=>x.trim());
  let output=false,finish=false;
  for(const line of lines){
    let item;try{item=JSON.parse(line)}catch{throw new Error('OpenCode output contains non-JSON event; inspect log')}
    if(item.type==='error'||item.error)throw new Error('OpenCode reported provider or execution error; inspect log');
    if(item.type==='text'&&typeof item.part?.text==='string'&&item.part.text.trim())output=true;
    if(item.type==='tool_use'&&item.part?.state?.status==='completed')output=true;
    if(item.type==='step_finish')finish=item.part?.reason==='stop';
  }
  if(!finish||!output)throw new Error('OpenCode output lacks completed response evidence');
}
