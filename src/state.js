import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';

const renameWait=new Int32Array(new SharedArrayBuffer(4));
function replaceStateFile(temp,file){
  // Windows scanners and other readers can temporarily hold a file handle.
  // Retry only known sharing errors, with a small finite 125ms wait budget.
  const delays=[0,15,35,75];
  for(const [index,delay] of delays.entries()){
    if(delay)Atomics.wait(renameWait,0,0,delay);
    try{fs.renameSync(temp,file);return}
    catch(e){if(index===delays.length-1||!['EPERM','EACCES','EBUSY'].includes(e.code))throw e}
  }
}
export function atomicJson(file, value) {
  const temp=file+'.'+process.pid+'.'+randomUUID()+'.tmp';
  let fd;
  try {
    fd=fs.openSync(temp,'wx',0o600); fs.writeFileSync(fd,JSON.stringify(value,null,2)+'\n'); fs.fsyncSync(fd); fs.closeSync(fd); fd=undefined;
    replaceStateFile(temp,file);
    // Directory fsync is supported on POSIX; Windows need not support directory open.
    try { const dir=fs.openSync(path.dirname(file),'r'); try {fs.fsyncSync(dir)} finally {fs.closeSync(dir)} } catch {}
  } finally {if(fd!==undefined) fs.closeSync(fd); try {fs.unlinkSync(temp)} catch {}}
}

export function storeDir(cwd, root) {
  return path.resolve(root ?? process.env.HANDOFF_CHAINS_HOME ?? path.join(cwd,'.chains'));
}
export function safeRunId(id) {
  if(typeof id!=='string' || !/^[a-z0-9][a-z0-9-]{0,127}$/.test(id)) throw new Error('Invalid run ID');
  return id;
}
export function safeStepId(id) {
  if(typeof id!=='string' || !/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/.test(id)) throw new Error('Invalid step ID');
  return id;
}
export function runDir(home,id) {
  const p=path.join(home,safeRunId(id));
  const stat=fs.lstatSync(p,{throwIfNoEntry:false});
  if(stat && (!stat.isDirectory() || stat.isSymbolicLink())) throw new Error('Refusing linked or invalid run directory');
  return p;
}
export const definitionDigest = definition => createHash('sha256').update(JSON.stringify(definition)).digest('hex');
export function makeRun(home, definition, repo) {
  fs.mkdirSync(home,{recursive:true,mode:0o700});
  const id=definition.name+'-'+Date.now().toString(36)+'-'+randomUUID().slice(0,8);
  const dir=runDir(home,id); fs.mkdirSync(dir,{mode:0o700});
  fs.mkdirSync(path.join(dir,'logs'),{mode:0o700});
  fs.mkdirSync(path.join(dir,'receipts'),{mode:0o700});
  const state={schemaVersion:1,id,definition,definitionDigest:definitionDigest(definition),repo,createdAt:new Date().toISOString(),updatedAt:null,status:'pending',attempts:0,activeMs:0,
    steps:Object.fromEntries(definition.steps.map(s=>[s.id,{status:'pending',attempts:0,history:[]}]))};
  save(dir,state); event(dir,'run.created',{id}); return {dir,state};
}
export const read = dir => {
  const data=JSON.parse(fs.readFileSync(path.join(dir,'state.json'),'utf8'));
  if(data.schemaVersion!==1) throw new Error('Unsupported run-state version');
  if(data.definitionDigest!==definitionDigest(data.definition))throw new Error('Run workflow digest mismatch; immutable definition was changed');
  return data;
};
export function save(dir,state) {state.updatedAt=new Date().toISOString(); atomicJson(path.join(dir,'state.json'),state)}
export function event(dir,type,data={}) {
  fs.appendFileSync(path.join(dir,'events.jsonl'),JSON.stringify({at:new Date().toISOString(),type,...data})+'\n',{mode:0o600});
}
export function receipt(dir,id,attempt, value) {
  const f=path.join(dir,'receipts',safeStepId(id)+'-'+attempt+'.json');
  if(fs.existsSync(f)) throw new Error('Receipt already exists for '+id+' attempt '+attempt);
  atomicJson(f,value); return f;
}
export function logPath(dir,id,attempt) {return path.join(dir,'logs',safeStepId(id)+'-'+attempt+'.log')}
export function getReceipt(dir,id,attempt) {
  try{return JSON.parse(fs.readFileSync(path.join(dir,'receipts',safeStepId(id)+'-'+attempt+'.json'),'utf8'))}catch(e){if(e.code==='ENOENT') return null; throw e}
}
export function pidAlive(pid) {
  if(!Number.isSafeInteger(pid)||pid<1) return false;
  try{process.kill(pid,0);return true}catch(e){return e.code==='EPERM'}
}
export function lockRun(dir) {
  const file=path.join(dir,'run.lock'), nonce=randomUUID();
  let fd;
  try {
    fd=fs.openSync(file,'wx',0o600);
    fs.writeFileSync(fd,JSON.stringify({pid:process.pid,nonce,at:Date.now()}));
    fs.fsyncSync(fd);fs.closeSync(fd);
    return ()=>{try{const lock=JSON.parse(fs.readFileSync(file,'utf8'));if(lock.nonce===nonce)fs.unlinkSync(file)}catch{}};
  } catch(e) {
    if(fd!==undefined){try{fs.closeSync(fd)}catch{};throw e}
    if(e.code!=='EEXIST')throw e;
    let old;
    try {old=JSON.parse(fs.readFileSync(file,'utf8'))}
    catch {throw new Error('Run lock unreadable; ensure no controller or child is active before manually removing run.lock')}
    if(pidAlive(old.pid))throw new Error('Run already active (pid '+old.pid+')');
    // Fail closed. Comparing and renaming a stale path is not an atomic compare-and-swap;
    // another controller could have replaced it after the read. Operator recovery only.
    throw new Error('Stale run lock (pid '+old.pid+'); verify no controller or child is active, then manually remove '+file+' and resume');
  }
}
export function stopFile(dir) {return path.join(dir,'STOP')}
export const isStopped = dir => fs.existsSync(stopFile(dir));
export function askStop(dir) {fs.writeFileSync(stopFile(dir),'stop\n',{mode:0o600});event(dir,'run.stop-requested')}
export function clearStop(dir) {fs.rmSync(stopFile(dir),{force:true})}
