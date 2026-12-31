#!/usr/bin/env node
/** Explicit project-only skill installer. Never edits existing settings/hooks. */
import { readFileSync, lstatSync, mkdirSync, copyFileSync, constants, unlinkSync, rmdirSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const source=resolve(dirname(fileURLToPath(import.meta.url)),'../skills/handoff-chains/SKILL.md');
const hosts={claude:['.claude','skills'],codex:['.agents','skills'],opencode:['.opencode','skills']};
function safeDir(root,parts,create=false){
  let p=root;
  for(const part of parts){
    p=join(p,part);
    let s=lstatSync(p,{throwIfNoEntry:false});
    if(!s){
      if(!create)return null;
      mkdirSync(p,{mode:0o755});
      s=lstatSync(p);
    }
    if(s.isSymbolicLink()||!s.isDirectory())throw Error('Refusing non-directory or linked path: '+p);
  }
  return p;
}
export function skillInstall(project,host,action='install'){
  const root=resolve(project), st=lstatSync(root,{throwIfNoEntry:false});
  if(!st||st.isSymbolicLink()||!st.isDirectory())throw Error('Choose an existing, non-symlink project directory');
  if(!Object.hasOwn(hosts,host))throw Error('Choose claude, codex or opencode');
  if(!['install','uninstall','status'].includes(action))throw Error('Invalid action');
  const dir=safeDir(root,[...hosts[host],'handoff-chains'],action==='install');
  if(!dir)return 'not-installed';
  const target=join(dir,'SKILL.md'), exists=lstatSync(target,{throwIfNoEntry:false});
  const original=readFileSync(source);
  if(exists&&(exists.isSymbolicLink()||!exists.isFile()))throw Error('Refusing linked/non-regular SKILL.md');
  const same=exists&&readFileSync(target).equals(original);
  if(exists&&!same)throw Error('Existing skill differs. Refusing overwrite or removal. Move or review it yourself.');
  if(action==='status')return same?'installed':'not-installed';
  if(action==='uninstall'){
    if(!same)return 'not-installed';
    unlinkSync(target);
    try{rmdirSync(dir)}catch(e){if(e.code!=='ENOTEMPTY'&&e.code!=='EEXIST')throw e}
    return 'uninstalled';
  }
  if(same)return 'already-installed';
  copyFileSync(source,target,constants.COPYFILE_EXCL);
  return 'installed';
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  const [action,host,project,...extra]=process.argv.slice(2);
  if(extra.length||!action||!host||!project){console.error('Usage: node tools/install-skill.mjs install|uninstall|status claude|codex|opencode <project-directory>');process.exitCode=1;}
  else try{console.log(skillInstall(project,host,action));}catch(e){console.error(e.message);process.exitCode=1;}
}
