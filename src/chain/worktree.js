// Git work for one chain: its own linked worktree and branch, with pushing switched off for every process it starts.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {childEnvironment} from '../adapter.js';
import {resolveTrustedNative} from '../platform.js';

const EXTRA=['CLAUDE_CONFIG_DIR','CLAUDE_CODE_GIT_BASH_PATH','PROGRAMFILES','PROGRAMFILES(X86)','PROGRAMW6432','PROGRAMDATA','COMMONPROGRAMFILES','PUBLIC','NUMBER_OF_PROCESSORS','PROCESSOR_ARCHITECTURE','OS','SHELL'];
// Session notes written by the handoff tool. They guide the next session and are never part of a change.
export const NOTES='.handoff';
const NOTE=NOTES+'/CURRENT.md',NOTE_LIMIT=6000;
let exe;
/** Removes every link at or under p, never what it points to. */
const unlinkLinks=p=>{
  const stat=fs.lstatSync(p,{throwIfNoEntry:false});
  if(stat?.isSymbolicLink())fs.unlinkSync(p);
  else if(stat?.isDirectory())for(const name of fs.readdirSync(p))unlinkLinks(path.join(p,name));
};
const run=(cwd,args,env,timeout=600000)=>execFileSync(exe??=resolveTrustedNative('git'),args,{cwd,env,encoding:'utf8',maxBuffer:64*1024*1024,timeout,stdio:['ignore','pipe','pipe'],windowsHide:true}).trimEnd();
const cleanEnv=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.toUpperCase().startsWith('GIT_')));
export function git(cwd,...args){
  try{return run(cwd,args,cleanEnv())}
  catch(e){throw new Error('git '+args[0]+' failed: '+String(e.stderr||e.message).trim().split('\n').slice(-3).join(' ').slice(0,400))}
}
/** For commands that talk to a remote: nobody is there to answer a login prompt, and a dead network must not hang the chain. */
export function gitRemote(cwd,...args){
  try{return run(cwd,args,{...cleanEnv(),GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'},120000)}
  catch(e){throw new Error('git '+args[0]+' failed: '+String(e.stderr||e.message).trim().split('\n').slice(-3).join(' ').slice(0,400))}
}
const real=p=>{const r=fs.realpathSync.native(p);return process.platform==='win32'?r.toLowerCase():r};
const commonDir=cwd=>real(path.resolve(cwd,git(cwd,'rev-parse','--git-common-dir')));

/** Environment for agents and tests. No API keys: a session uses the signed-in plan unless the owner lists the key under env. */
export function guardedEnvironment(repo,state,names=[]){
  const env=childEnvironment(),extra=new Set([...EXTRA,...names.map(x=>x.toUpperCase())]);
  for(const [k,v] of Object.entries(process.env))if(extra.has(k.toUpperCase()))env[k]=v;
  const settings=[],add=(k,v)=>settings.push([k,v]);
  for(const remote of git(repo,'remote').split(/\r?\n/).filter(Boolean)){
    let own='';try{own=git(repo,'config','--get-all','remote.'+remote+'.pushurl')}catch{}
    if(own)add('remote.'+remote+'.pushurl',''); // an empty value clears the list, otherwise ours is only added to it
    add('remote.'+remote+'.pushurl','disabled://no-push');
  }
  for(const scheme of ['https://','http://','ssh://','git://','git@','file://'])add('url.disabled://no-push/.pushInsteadOf',scheme);
  env.GIT_CONFIG_COUNT=String(settings.length);
  settings.forEach(([k,v],i)=>{env['GIT_CONFIG_KEY_'+i]=k;env['GIT_CONFIG_VALUE_'+i]=v});
  const noGh=path.join(state,'no-gh');fs.mkdirSync(noGh,{recursive:true});
  Object.assign(env,{GH_TOKEN:'blocked',GH_CONFIG_DIR:noGh,GIT_TERMINAL_PROMPT:'0',HANDOFF_CHAIN:'1'});
  for(const remote of git(repo,'remote').split(/\r?\n/).filter(Boolean)){
    const urls=run(repo,['remote','get-url','--push','--all',remote],env).split(/\r?\n/);
    if(!urls.every(u=>u.startsWith('disabled://')))throw new Error('Cannot switch off pushing for remote '+remote+'; update Git or remove its pushurl');
  }
  return env;
}

/** For an agent that logs in by itself: without the GH_TOKEN placeholder, and with the real one only if names lists it. */
export function ownLoginEnvironment(env,names=[]){
  const {GH_TOKEN,...own}=env;
  if(names.some(n=>n.toUpperCase()==='GH_TOKEN'))for(const [k,v] of Object.entries(process.env))if(k.toUpperCase()==='GH_TOKEN')own[k]=v;
  return own;
}

export function openWorktree(repo,target,config){
  let created=false;
  if(!fs.existsSync(target)){
    git(repo,'check-ref-format','--branch',config.branch);
    let exists=true;try{git(repo,'rev-parse','--verify','--quiet','refs/heads/'+config.branch)}catch{exists=false}
    git(repo,'worktree','add',...(exists?[target,config.branch]:['-b',config.branch,target,config.base??'HEAD']));
    created=true;
  }
  if(commonDir(target)!==commonDir(repo))throw new Error(target+' is not a worktree of '+repo);
  const gitDir=path.resolve(target,git(target,'rev-parse','--git-dir'));
  if(real(gitDir)===commonDir(target))throw new Error('Refusing to work in the main checkout; pass --worktree with a separate folder');
  const root=git(target,'rev-parse','--show-toplevel');
  const branch=git(root,'branch','--show-current');
  if(branch!==config.branch)throw new Error('Worktree is on branch "'+branch+'", expected "'+config.branch+'"');
  return {root,gitDir,created};
}

export class Tree{
  constructor(root,branch){this.root=root;this.branch=branch}
  git(...args){return git(this.root,...args)}
  head(){return this.git('rev-parse','HEAD')}
  dirty(){return this.git('status','--porcelain').split('\n').some(l=>l&&!/^\?\? "?\.handoff(\/|"?$)/.test(l))}
  onBranch(){return this.git('branch','--show-current')===this.branch}
  /** Stage everything since base, also when the agent made commits, and return the exact tree. */
  stage(base){this.git('reset','-q','--soft',base);this.git('add','-A');this.git('reset','-q',base,'--',NOTES);return this.git('write-tree')}
  /** The note a session left, or ''. A tracked note counts only if it differs from base; links out of the worktree are ignored. */
  readNote(base){
    try{
      const file=fs.realpathSync.native(path.join(this.root,NOTE)),inside=path.relative(fs.realpathSync.native(this.root),file);
      if(inside.startsWith('..')||path.isAbsolute(inside)||!fs.statSync(file).isFile())return '';
      if(this.git('ls-tree','--name-only',base,'--',NOTE)&&!this.git('diff','--name-only',base,'--',NOTE))return '';
      const fd=fs.openSync(file,'r'),buf=Buffer.alloc(NOTE_LIMIT);
      try{return buf.toString('utf8',0,fs.readSync(fd,buf,0,buf.length,0)).trim()}finally{fs.closeSync(fd)}
    }catch(e){if(['ENOENT','ENOTDIR','ELOOP'].includes(e.code))return '';throw e}
  }
  /** Removes the last session's note and puts tracked files under .handoff/ back as base has them. */
  clearNote(base){
    const dir=path.join(this.root,NOTES),tracked=this.git('ls-tree','-r','--name-only',base,'--',NOTES).split('\n').filter(Boolean);
    unlinkLinks(dir); // first: git and rm would otherwise write and delete through them
    if(tracked.length)this.git('checkout','-q',base,'--',NOTES);
    // The checkout can bring back a tracked link, so look again before deleting.
    if(!tracked.includes(NOTE)&&fs.lstatSync(dir,{throwIfNoEntry:false})?.isDirectory())fs.rmSync(path.join(this.root,NOTE),{recursive:true,force:true});
  }
  staged(...args){return this.git('diff','--cached','--name-only','--no-renames','-z',...args).split('\0').filter(Boolean)}
  restore(tree){this.git('read-tree',tree);this.git('checkout-index','-af');this.git('clean','-fdq')}
  commit(message,step){this.git('commit','-q','-m',message,'-m','Handoff-Chain-Step: '+step);return this.git('rev-parse','--short','HEAD')}
  park(step,base){
    let branch=null;
    if(this.staged().length){
      const at=new Date().toISOString().slice(2,19).replace(/\D/g,'');
      this.git('commit','-q','--no-verify','-m','wip: parked '+step);
      const name='parked/'+this.branch.replaceAll('/','-')+'-'+step+'-'+at;
      branch=name;
      for(let n=2;this.git('branch','--list',branch);n++)branch=name+'-'+n; // parked twice in the same second
      this.git('branch',branch);
    }
    this.git('reset','-q','--hard',base);
    return branch;
  }
}
