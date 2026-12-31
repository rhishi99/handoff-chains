import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {read,safeStepId} from './state.js';
import {integrationHead,git} from './workspace.js';

function digestFile(dir,relative){
  if(!relative||typeof relative!=='string'||path.isAbsolute(relative))return null;
  const file=path.resolve(dir,relative),rel=path.relative(dir,file);
  if(rel==='..'||rel.startsWith('..'+path.sep)||!rel)return null;
  for(const part of rel.split(path.sep)){
    if(part==='.git'||part==='..')return null;
  }
  let current=dir;
  for(const part of rel.split(path.sep)){
    current=path.join(current,part);
    const info=fs.lstatSync(current,{throwIfNoEntry:false});
    if(!info||info.isSymbolicLink())return null;
  }
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>32*1024*1024)return null;
  return {sha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),bytes:stat.size};
}
export function evidenceReport(dir){
  const state=read(dir),eventsFile=path.join(dir,'events.jsonl');
  const gateEvents=[];
  let eventsComplete=true;
  const eventDigest=digestFile(dir,'events.jsonl');
  if(eventDigest){
    for(const line of fs.readFileSync(eventsFile,'utf8').split(/\r?\n/).filter(Boolean)){
      try{
        const event=JSON.parse(line);
        if(event.type==='gate.finished'||event.type==='gate.combined-finished'){
          if(typeof event.step!=='string'||!state.steps[event.step]||!Number.isSafeInteger(event.attempt)||!Number.isSafeInteger(event.gate)||typeof event.ok!=='boolean')throw Error('Malformed gate record');
          gateEvents.push({step:event.step,attempt:event.attempt,gate:event.gate,combined:event.type==='gate.combined-finished',cleanCandidate:event.cleanCandidate===true,ok:event.ok,exitCode:Number.isInteger(event.exitCode)?event.exitCode:null});
        }
      }catch{eventsComplete=false;}
    }
  }else eventsComplete=false;
  let integration=null;
  if(state.repo){
    try{
      const wd=path.join(dir,'integration');
      const observed=integrationHead(wd);
      const clean=git(wd,['status','--porcelain','--untracked-files=all'])==='';
      integration={base:state.repo.base,acceptedHead:state.repo.head,observedHead:observed,clean,verified:observed===state.repo.head&&clean};
    }catch{integration={base:state.repo.base,acceptedHead:state.repo.head,observedHead:null,clean:null,verified:false}}
  }
  const steps=[];
  for(const def of state.definition.steps){
    const s=state.steps[def.id],id=safeStepId(def.id);
    const evidence=[];
    for(let i=1;i<=s.attempts;i++){
      const r=digestFile(dir,'receipts/'+id+'-'+i+'.json');
      const log=digestFile(dir,'logs/'+id+'-'+i+'.log');
      const stderr=digestFile(dir,'logs/'+id+'-'+i+'-stderr.log');
      evidence.push({attempt:i,receipt:r,stdout:log,stderr});
    }
    steps.push({id,type:def.type,status:s.status,attempts:s.attempts,commit:s.commit??null,approvedHead:s.approval?.approvedHead??null,
      gateResults:gateEvents.filter(g=>g.step===id),evidence});
  }
  return {schemaVersion:1,runId:state.id,workflow:state.definition.name,definitionDigest:state.definitionDigest,status:state.status,attempts:state.attempts,
    activeMs:state.activeMs,needsAttention:steps.filter(s=>['parked','blocked','stopped'].includes(s.status)).map(s=>s.id),integration,events:{digest:eventDigest,complete:eventsComplete},steps,
    note:'Portable local evidence summary; excludes task prompts, raw output, error text, credentials and machine paths. Digests identify retained local files; they are not a signed attestation. A successful status is not a security guarantee or authorization to publish.'};
}
