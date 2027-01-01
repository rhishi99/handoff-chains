// Builds a throwaway repository and a chain folder that uses the fake agent.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {runChain} from '../src/chain/runner.js';

export const fake=fileURLToPath(new URL('./fake-claude.mjs',import.meta.url));
export const fakeAgy=fileURLToPath(new URL('./fake-agy.mjs',import.meta.url));
export const fakeCodex=fileURLToPath(new URL('./fake-codex.mjs',import.meta.url));
export const fakeCopilot=fileURLToPath(new URL('./fake-copilot.mjs',import.meta.url));
export const fakeGemini=fileURLToPath(new URL('./fake-gemini.mjs',import.meta.url));
export const fakeOpenCode=fileURLToPath(new URL('./fake-opencode.mjs',import.meta.url));
export const bin=fileURLToPath(new URL('../bin/handoff-chains.js',import.meta.url));
// Without inherited config: a chain running these tests switches off pushing, also to the throwaway remotes made here.
const gitEnv=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.toUpperCase().startsWith('GIT_CONFIG')));
export const git=(cwd,...a)=>execFileSync('git',a,{cwd,env:gitEnv(),encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
export const PASS={answer:'Looks right.\nVERDICT: PASS'},FIX={answer:'a.txt:1 is wrong\nVERDICT: FIX'};
export const brief=(n='a')=>`Commit: feat: add ${n}\nAllowed: ^(${n}\\.txt|test/)\n\nCreate ${n}.txt.\nTests: this line is prose, not a header.\n`;

export function setup(t,script,{briefs={'01-a':brief()},config='',program=fake}={}){
  const root=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'chain-test-')));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100}));
  const repo=path.join(root,'repo'),folder=path.join(root,'chain'),play=path.join(root,'play'),remote=path.join(root,'remote.git');
  for(const d of [repo,folder,play])fs.mkdirSync(d);
  git(root,'init','-q','--bare',remote);git(repo,'init','-q','-b','main');
  for(const [k,v] of [['user.name','T'],['user.email','t@example.invalid'],['core.autocrlf','false'],['commit.gpgsign','false']])git(repo,'config',k,v);
  git(repo,'remote','add','origin',remote);
  fs.mkdirSync(path.join(repo,'test'));fs.writeFileSync(path.join(repo,'test/keep.txt'),'keep\n');
  // The check fails while any file contains the word BROKEN, and leaves a stray file behind.
  fs.writeFileSync(path.join(repo,'check.cjs'),"const fs=require('fs');fs.writeFileSync('stray.log','x');for(const f of fs.readdirSync('.'))if(f.endsWith('.txt')&&fs.readFileSync(f,'utf8').includes('BROKEN')){console.error('found broken text');process.exit(1)}\n");
  git(repo,'add','-A');git(repo,'commit','-q','-m','start');
  fs.writeFileSync(path.join(play,'script.json'),JSON.stringify(script));
  fs.writeFileSync(path.join(folder,'chain.yaml'),`agent: [node, ${JSON.stringify(program)}, ${JSON.stringify(play)}]\nchecks: [[node, check.cjs]]\n${/^requireTests:/m.test(config)?'':'requireTests: false\n'}${config}`);
  for(const [k,v] of Object.entries(briefs))fs.writeFileSync(path.join(folder,k+'.md'),v);
  const wt=path.join(root,'wt'),slept=[];
  return {root,repo,folder,play,wt,remote,slept,prompt:n=>fs.readFileSync(path.join(play,'prompt-'+n+'.txt'),'utf8'),
    calls:()=>fs.readdirSync(play).filter(f=>f.startsWith('prompt-')).length,
    report:()=>fs.readFileSync(path.join(folder,'logs/REPORT.md'),'utf8'),
    run:(o={})=>runChain(folder,{repo,worktree:wt,quiet:true,...o})};
}
// Time moves only when the runner sleeps.
export function clock(t){const start=Date.now();let skipped=0;const real=Date.now;Date.now=()=>real()+skipped;t.after(()=>{Date.now=real});return {start,skipped:()=>skipped,sleep:async ms=>{skipped+=ms}}}
