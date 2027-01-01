// Saves the chain's own branches to a remote after each task, so a dead computer does not lose them.
// Only the runner pushes. The agents it starts stay cut off; see guardedEnvironment in worktree.js.
import {git,gitRemote} from './worktree.js';

const oneLine=e=>e.message.replace(/\/\/[^@/\s]+@/g,'//').replace(/\s+/g,' ').trim();

/** The addresses a remote pushes to. Throws when the remote does not exist. */
export function pushUrls(repo,remote){
  if(!git(repo,'remote').split(/\r?\n/).includes(remote))throw new Error('chain.yaml: push names the remote "'+remote+'", but this repository has no such remote. Add it with git remote add, or set push: false');
  return git(repo,'remote','get-url','--push','--all',remote);
}

export class Pusher{
  constructor(root,remote){this.root=root;this.remote=remote;this.urls=pushUrls(root,remote)}
  /** Refuses the remote's default branch, and an empty remote, where the first branch pushed would become the default. */
  guard(branch){
    if(pushUrls(this.root,this.remote)!==this.urls)throw new Error('the address of '+this.remote+' changed during the run');
    const refs=gitRemote(this.root,'ls-remote','--symref',this.urls.split(/\r?\n/)[0],'HEAD','refs/heads/*');
    if(!refs)throw new Error(this.remote+' is empty; push your main branch there first');
    if(refs.split(/\r?\n/).includes('ref: refs/heads/'+branch+'\tHEAD'))throw new Error(branch+' is the default branch of '+this.remote);
  }
  /** Pushes what is new. Never forces and never throws: a failed push must not stop the chain. */
  save(state){
    const steps=Object.values(state.steps),old=state.push?.remote===this.remote?state.push:null;
    const push=state.push={remote:this.remote,saved:old?.saved??{},error:null};
    const branches=[...new Set([...(steps.some(s=>s.status==='landed')?[state.branch]:[]),...(state.parked??[]),...steps.map(s=>s.branch).filter(Boolean)])];
    const pushed=[];let guarded=false;
    for(const branch of branches){
      let sha;try{sha=git(this.root,'rev-parse','--verify','--quiet','refs/heads/'+branch)}catch{continue} // the owner deleted it
      if(push.saved[branch]===sha)continue;
      try{
        if(!guarded){this.guard(state.branch);guarded=true}
        gitRemote(this.root,'push','--quiet',this.remote,sha+':refs/heads/'+branch);
        push.saved[branch]=sha;pushed.push(branch);
      }catch(e){push.error=oneLine(e);if(!guarded)break}
    }
    return {pushed,error:push.error};
  }
}
