import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathInScope } from './config.js';
import { safeStepId } from './state.js';
import {resolveTrustedNative} from './platform.js';

const gitEnv=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.toUpperCase().startsWith('GIT_')));
let gitExecutable;
export function git(cwd,args,options={}) {
  gitExecutable??=resolveTrustedNative('git');
  return execFileSync(gitExecutable,['-c','core.hooksPath='+path.join(cwd,'.git','no-handoff-hooks'),'-c','user.name=Handoff Chains','-c','user.email=handoff-chains@localhost','-c','commit.gpgSign=false',...args],{cwd,encoding:'utf8',maxBuffer:8*1024*1024,timeout:120000,env:gitEnv(),stdio:['ignore','pipe','pipe'],...options}).trimEnd();
}
// Explicit Git state only; original checkout is never modified by engine.
export function repoRoot(cwd) {
  try{return git(cwd,['rev-parse','--show-toplevel'])}catch{return null}
}
export function initialRepo(cwd,home,requiresWorkspace) {
  if(!requiresWorkspace)return null;
  const root=repoRoot(cwd);
  if(!root)throw new Error('Shell/agent steps need a committed Git repository; run from its root or pass --repo');
  const base=git(root,['rev-parse','HEAD']);
  // Refuse dirty tracked files or untracked files, except our local state directory.
  const untracked=git(root,['ls-files','--others','--exclude-standard','-z']).split('\0').filter(Boolean);
  const homeRel=path.relative(root,home).split(path.sep).join('/');
  const bad=untracked.filter(p=>!(homeRel && !homeRel.startsWith('..') && (p===homeRel || p.startsWith(homeRel+'/'))));
  if(git(root,['status','--porcelain','--untracked-files=no']) || bad.length)throw new Error('Git checkout is not clean; commit/stash your work first (never modified by Handoff Chains)');
  return {root,base,head:base};
}
export function initIntegration(dir,repo) {
  if(!repo)return null;
  const integration=path.join(dir,'integration');
  if(!fs.existsSync(integration))git(repo.root,['worktree','add','--detach',integration,repo.base]);
  return integration;
}
export function worktree(dir,repo,step,attempt,base) {
  if(!repo)return null;
  const target=path.join(dir,'workspaces',safeStepId(step)+'-'+attempt);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  if(fs.existsSync(target))throw new Error('Attempt workspace already exists; inspect before retry');
  git(repo.root,['worktree','add','--detach',target,base]);
  return target;
}
const nul = s => s.split('\0').filter(Boolean);
export function changedFiles(wd,base) {
  if(!wd)return [];
  const status=nul(git(wd,['status','--porcelain=v1','-z','--untracked-files=all','--no-renames']));
  // --no-renames means old and new paths are explicit.
  const changed=new Set(status.map(x=>x.slice(3)));
  // Agents can commit too; include any commits relative to the task base.
  for(const f of nul(git(wd,['diff','--name-only','-z','--no-renames',base,'HEAD','--'])))changed.add(f);
  return [...changed].sort();
}
export function verifyScope(wd,base,step){
  const files=changedFiles(wd,base);
  if(!step.writes && files.length)throw new Error('Read-only step modified workspace: '+files.join(', '));
  const outside=files.filter(p=>!pathInScope(p,step.scope));
  if(outside.length)throw new Error('Scope violation: '+outside.join(', '));
  for(const file of files){
    let parent=wd;
    for(const part of file.split('/')){
      parent=path.join(parent,part);
      if(fs.lstatSync(parent,{throwIfNoEntry:false})?.isSymbolicLink())throw new Error('Changed symlink or symlink path refused: '+file);
    }
  }
  return files;
}
export function snapshot(wd,base,step){
  const files=verifyScope(wd,base,step);
  if(!wd||!files.length)return null;
  // Rebuild a single commit from the full accepted tree, independent of worker commits.
  git(wd,['reset','--soft',base]);
  git(wd,['add','-A','--']);
  const modes=git(wd,['diff','--cached','--raw','--no-renames']);
  if(modes.split('\n').some(line=>/^:(?:120000|160000) |^:\d{6} (?:120000|160000) /.test(line)))throw new Error('Changed symlink/submodule entries refused');
  if(!git(wd,['diff','--cached','--name-only']))return null;
  git(wd,['commit','--no-verify','-m','handoff-chains: '+step.id]);
  return git(wd,['rev-parse','HEAD']);
}
export function integrationHead(integration){return integration?git(integration,['rev-parse','HEAD']):null}
export function land(integration,commit,expected){
  if(!integration || !commit)return integrationHead(integration);
  if(integrationHead(integration)!==expected || git(integration,['status','--porcelain']))throw new Error('Integration tree drift; inspect before resuming');
  try{git(integration,['cherry-pick',commit]);return integrationHead(integration)}
  catch(e){try{git(integration,['cherry-pick','--abort'])}catch{}; throw new Error('Integration conflict: '+String(e.stderr??e.message).split('\n').slice(0,4).join(' '))}
}
export function acceptedTree(wd) {
  if(!wd)return null;
  // Stage changes in isolated worktree to get the exact content hash, not a diff/path list.
  git(wd,['add','-A','--']);return git(wd,['write-tree']);
}
export function recoveredLanding(integration,intent){
  const head=integrationHead(integration);
  if(head===intent.before)return null;
  // A single exact patch immediately after saved HEAD proves the cherry-pick went through.
  const parent=git(integration,['show','-s','--format=%P',head]);
  if(parent!==intent.before)return null;
  const a=git(integration,['show','--format=','--binary','--no-renames',head]);
  const b=git(integration,['show','--format=','--binary','--no-renames',intent.commit]);
  return a===b?head:null;
}

export function rollbackLanding(integration,expectedHead,before){
  if(integrationHead(integration)!==expectedHead || git(integration,['status','--porcelain']))throw new Error('Cannot roll back altered integration tree; inspect manually');
  git(integration,['reset','--hard',before]);
}
