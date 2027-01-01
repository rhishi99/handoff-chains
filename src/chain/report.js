import fs from 'node:fs';
import path from 'node:path';
import {PROVIDERS} from './providers.js';

const cell=t=>String(t??'').replace(/\s+/g,' ').replaceAll('|','\\|').slice(0,240);
const k=n=>n===null?'unknown':n?Math.round(n/1000)+'k':'-';
const usd=n=>n===undefined||n===null?'-':'$'+n.toFixed(2);
const unknown=(values,total)=>values.includes(null)?null:total(values);
export function summary(state){
  const steps=Object.values(state.steps),count=x=>steps.filter(s=>s.status===x).length;
  return {name:state.name,status:state.status,message:state.message,branch:state.branch,worktree:state.worktree,landed:count('landed'),parked:count('parked'),blocked:count('blocked'),
    alreadyDone:count('already-done'),pending:count('pending')+count('running'),sessions:steps.reduce((n,s)=>n+s.sessions,0),largestContext:unknown(steps.map(s=>s.peak),v=>Math.max(0,...v)),pushError:state.push?.error??null,outputTokens:unknown(steps.map(s=>s.output),v=>v.reduce((n,x)=>n+x,0)),limitWaits:state.limits.length,
    costUsd:state.spent===undefined?null:Math.round(state.spent*1e4)/1e4,costEstimated:!!state.spentEstimated};
}
function pushLines(state,config){
  const same=state.push?.remote===config.push,saved=same?Object.keys(state.push?.saved??{}):[],error=config.push&&same&&state.push?.error;
  if(!saved.length&&!error)return ['Nothing was pushed.'];
  return [...(saved.length?['Pushed to `'+config.push+'`: '+saved.map(b=>'`'+b+'`').join(', ')+'.']:[]),...(error?['Last push FAILED, newer work is only on this computer: '+cell(error)]:[])];
}
export function reportText(state,config){
  const t=summary(state),lines=['# Chain '+state.name+': '+state.status,'',
    t.landed+' landed, '+t.parked+' parked, '+t.blocked+' blocked, '+t.alreadyDone+' already done, '+t.pending+' not finished.',
    ...(state.message?['',state.message]:[]),'',
    '| Step | Result | Commit or branch | Sessions | Largest context | Cost | Note |','| --- | --- | --- | --- | --- | --- | --- |'];
  for(const [name,s] of Object.entries(state.steps))lines.push('| '+[name,s.status,s.commit??s.branch??'-',s.sessions,k(s.peak),usd(s.cost),cell(s.note)||'-'].join(' | ')+' |');
  if(state.invalid?.length)lines.push('','Skipped, fix the header:',...state.invalid.map(e=>'- '+cell(e)));
  for(const f of state.final??[])lines.push('','Final check `'+f.command+'`: '+(f.ok?'passed':'FAILED'));
  lines.push('',t.sessions+' sessions. Largest context: '+k(t.largestContext)+(PROVIDERS[config.provider].contextNote??' tokens (new session at '+k(config.handoffAt)+')')+'. Usage-limit waits: '+t.limitWaits+'.',
    ...(t.costUsd===null?[]:['Cost at API list prices: '+usd(t.costUsd)+(config.spendCap?' of '+usd(config.spendCap):'')+(t.costEstimated?'. Part of it is an estimate, because some sessions were ended early':'')+'. On a Claude plan this is not a bill.']),
    'Started '+state.startedAt+'. Updated '+new Date().toISOString()+'.','',
    ...pushLines(state,config),'Review branch `'+state.branch+'` in `'+state.worktree+'`, then merge it yourself.','');
  return lines.join('\n');
}
export function writeReport(dir,state,config){
  // A reader such as an editor can briefly lock the file on Windows; the next save writes it again.
  try{fs.writeFileSync(path.join(dir,'REPORT.md'),reportText(state,config))}catch{}
}
