import fs from 'node:fs';
import path from 'node:path';

const cell=t=>String(t??'').replace(/\s+/g,' ').replaceAll('|','\\|').slice(0,240);
const k=n=>n?Math.round(n/1000)+'k':'-';
export function summary(state){
  const steps=Object.values(state.steps),count=x=>steps.filter(s=>s.status===x).length;
  return {name:state.name,status:state.status,message:state.message,branch:state.branch,worktree:state.worktree,landed:count('landed'),parked:count('parked'),blocked:count('blocked'),
    alreadyDone:count('already-done'),pending:count('pending')+count('running'),sessions:steps.reduce((n,s)=>n+s.sessions,0),largestContext:Math.max(0,...steps.map(s=>s.peak)),outputTokens:steps.reduce((n,s)=>n+s.output,0),limitWaits:state.limits.length};
}
export function reportText(state,config){
  const t=summary(state),lines=['# Chain '+state.name+': '+state.status,'',
    t.landed+' landed, '+t.parked+' parked, '+t.blocked+' blocked, '+t.alreadyDone+' already done, '+t.pending+' not finished.',
    ...(state.message?['',state.message]:[]),'',
    '| Step | Result | Commit or branch | Sessions | Largest context | Note |','| --- | --- | --- | --- | --- | --- |'];
  for(const [name,s] of Object.entries(state.steps))lines.push('| '+[name,s.status,s.commit??s.branch??'-',s.sessions,k(s.peak),cell(s.note)||'-'].join(' | ')+' |');
  if(state.invalid?.length)lines.push('','Skipped, fix the header:',...state.invalid.map(e=>'- '+cell(e)));
  for(const f of state.final??[])lines.push('','Final check `'+f.command+'`: '+(f.ok?'passed':'FAILED'));
  lines.push('',t.sessions+' sessions. Largest context: '+k(t.largestContext)+' tokens (new session at '+k(config.handoffAt)+'). Usage-limit waits: '+t.limitWaits+'.',
    'Started '+state.startedAt+'. Updated '+new Date().toISOString()+'.','',
    'Nothing was pushed. Review branch `'+state.branch+'` in `'+state.worktree+'`, then push it yourself.','');
  return lines.join('\n');
}
export function writeReport(dir,state,config){
  // A reader such as an editor can briefly lock the file on Windows; the next save writes it again.
  try{fs.writeFileSync(path.join(dir,'REPORT.md'),reportText(state,config))}catch{}
}
