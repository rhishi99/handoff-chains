import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const envValue=(env,key)=>Object.entries(env).find(([k])=>k.toUpperCase()===key)?.[1];
const regularFile=p=>{try{return fs.statSync(p).isFile()}catch{return false}};
const absolutePathDirs=env=>String(envValue(env,'PATH')??'').split(path.delimiter).map(x=>x.replace(/^"|"$/g,'')).filter(x=>path.isAbsolute(x));
/** Bare controller/native commands are resolved outside the task worktree.
 * Ignore relative PATH segments, which could otherwise resolve against cwd. */
export function resolveTrustedNative(command,env=process.env){
  if(path.isAbsolute(command))return fs.realpathSync(command);
  if(command.includes('/')||command.includes('\\'))throw Error('Expected a bare executable name or absolute path');
  const ext=path.extname(command).toLowerCase();
  const names=process.platform==='win32'&&!['.exe','.com'].includes(ext)?[command+'.exe',command+'.com']:[command];
  for(const dir of absolutePathDirs(env))for(const name of names){
    const candidate=path.join(dir,name);
    if(!regularFile(candidate))continue;
    try{fs.accessSync(candidate,fs.constants.X_OK);return fs.realpathSync(candidate)}catch{}
  }
  throw Error('Native executable '+command+' not found in absolute PATH entries; use an explicit executable or Node script');
}
// Agents installed with npm: the Node script behind each command shim, beside it.
const NPM_AGENTS={codex:['node_modules','@openai','codex','bin','codex.js'],copilot:['node_modules','@github','copilot','npm-loader.js'],
  gemini:['node_modules','@google','gemini-cli','bundle','gemini.js']};
/** Resolve only official known Windows npm shims. Never run a command shell. */
export function resolveInvocation(command,args,{cwd=process.cwd(),env=process.env}={}){
  if(process.platform!=='win32')return {command,args};
  const ext=path.extname(command).toLowerCase();
  const name=path.basename(command,ext).toLowerCase();
  const specified=command.includes('/')||command.includes('\\');
  const shim=['.cmd','.bat','.ps1'].includes(ext);
  // Explicit paths represent the reviewed workflow's own selection. Bare
  // native commands are resolved absolutely so Windows cannot prefer cwd.
  if(!['npm','npx','opencode',...Object.keys(NPM_AGENTS)].includes(name)){
    if(shim)throw Error('Windows script shims require an explicit native executable or Node script; shell execution is disabled');
    return {command:specified?command:resolveTrustedNative(command,env),args};
  }
  if(ext&&!shim)return {command:specified?command:resolveTrustedNative(command,env),args};
  const dirs=specified?[path.resolve(cwd,path.dirname(command))]:absolutePathDirs(env);
  for(const dir of dirs){
    const native=path.join(dir,name+'.exe');
    if(!ext&&regularFile(native))return {command:native,args};
    if(!regularFile(path.join(dir,name+'.cmd')))continue;
    const script=name==='npm'||name==='npx'?['node_modules','npm','bin',name+'-cli.js']:NPM_AGENTS[name];
    if(script){
      const js=path.join(dir,...script);
      if(regularFile(js))return {command:regularFile(path.join(dir,'node.exe'))?path.join(dir,'node.exe'):process.execPath,args:[js,...args]};
    }else{
      const exe=path.join(dir,'node_modules','opencode-ai','bin','opencode.exe');
      if(regularFile(exe))return {command:exe,args};
    }
    throw Error('Cannot resolve '+name+' shim to its known native/Node entry point; use an explicit executable or Node script');
  }
  // Never fall back to Windows' bare-name lookup in a task-controlled cwd.
  if(!ext&&!specified)return {command:resolveTrustedNative(command,env),args};
  throw Error('Windows shim not found: '+name+'; use an explicit executable or Node script');
}
/** Timeout/stop of a still-running child: best-effort recursive Windows cleanup.
 * Normal leader exit / detached descendants need stronger OS-level containment. */
export function terminateWindowsTree(child,signal){
  if(!child?.pid||child.exitCode!==null||child.signalCode!==null)return;
  const systemRoot=envValue(process.env,'SYSTEMROOT')||'C:\\Windows';
  const taskkill=path.join(systemRoot,'System32','taskkill.exe');
  try{
    const result=spawnSync(taskkill,['/PID',String(child.pid),'/T','/F'],{shell:false,windowsHide:true,stdio:'ignore',timeout:3000});
    if(result.status===0)return;
  }catch{}
  // Only the direct child is safe to kill with Node if tree termination failed.
  try{child.kill(signal)}catch{}
}

