// A chain is a folder: chain.yaml, optional _rules.md and _review.md, and one numbered Markdown brief per task.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import YAML from 'yaml';
import {git} from './worktree.js';
import {PROVIDERS} from './providers.js';

const TEST_FILES='(^|/)(tests?|__tests__)/|[._-](test|spec)\\.[^/]+$|(^|/)test_[^/]+$';
const defaults={version:1,provider:'claude',model:'sonnet',effort:'medium',agent:['claude'],handoffAt:130000,stepMinutes:25,reviewMinutes:12,review:true,startup:'light',routes:{},
  setup:[],tests:{},checks:[],final:[],testFiles:TEST_FILES,requireTests:true,env:[],push:false,spendCap:false};
const known=new Set([...Object.keys(defaults),'branch','base','helper']);
const HEADERS=['Commit','Allowed','Model','Route','Review'];
// What a route leaves out comes from the chain's own model and effort. Only Claude Code has default model names.
const ROUTES={code:{},ui:{},light:{},review:{}};
// Claude Code's short names, which other agents do not know.
const CLAUDE_ALIAS=/^(sonnet|opus|haiku|fable)$/i;
const isArgv=v=>Array.isArray(v)&&v.length>0&&v.every(x=>typeof x==='string'&&x);
const fail=m=>{throw new Error('chain.yaml: '+m)};

export function regex(text,what){try{return new RegExp(text)}catch{throw new Error(what+' is not a valid pattern: '+text)}}

export function loadConfig(folder){
  const file=path.join(folder,'chain.yaml');
  if(!fs.existsSync(file))throw new Error('No chain.yaml in '+folder+'; create one with: handoff-chains init <folder>');
  const raw=YAML.parse(fs.readFileSync(file,'utf8'),{maxAliasCount:0})??{};
  if(typeof raw!=='object'||Array.isArray(raw))fail('expected settings');
  for(const k of Object.keys(raw))if(!known.has(k))fail('unknown setting '+k);
  const c={...defaults,...raw,name:path.basename(folder).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'chain'};
  c.branch??='chain/'+c.name;
  const names=Object.keys(PROVIDERS);
  if(!names.includes(c.provider))fail('provider must be '+names.slice(0,-1).join(', ')+' or '+names.at(-1));
  const provider=PROVIDERS[c.provider],own=provider.ownModel;
  if(own){
    if(raw.model===undefined){
      if(!own.model)fail('provider '+c.provider+' needs a model'+own.list);
      c.model=own.model;
    }
    if(!own.xhigh&&/xhigh/i.test(c.model))fail('model must not be an xhigh one with provider '+c.provider);
    if(CLAUDE_ALIAS.test(c.model))fail('model '+c.model+' is a Claude Code name'+own.names);
    if(own.pattern&&!own.pattern.test(c.model))fail('model '+c.model+' must look like provider/model'+own.list);
    c.agent=raw.agent??[...provider.agent];
  }
  c.helper??=provider.helper??false;
  if(c.helper!==false&&(typeof c.helper!=='string'||!/^[A-Za-z0-9][\w.:\/-]*$/.test(c.helper)))fail('helper must be false or a model name');
  if(provider.helperRefusal&&c.helper)fail(provider.helperRefusal);
  if(!['light','full'].includes(c.startup))fail('startup must be light or full');
  if(c.version!==1)fail('version must be 1');
  for(const k of ['branch','model','effort'])if(typeof c[k]!=='string'||!c[k]||c[k].startsWith('-'))fail(k+' must be text');
  if(!c.routes||typeof c.routes!=='object'||Array.isArray(c.routes))fail('routes must map a name to a model and effort');
  for(const [name,r] of Object.entries(c.routes)){
    if(!/^[a-z][a-z0-9-]*$/.test(name))fail('routes.'+name+' is not a usable name');
    if(!r||typeof r!=='object'||Array.isArray(r))fail('routes.'+name+' must have a model, an effort or both');
    for(const [k,v] of Object.entries(r)){
      if(!['model','effort'].includes(k))fail('unknown setting routes.'+name+'.'+k);
      if(typeof v!=='string'||!/^[A-Za-z0-9][\w.:\/-]*$/.test(v))fail('routes.'+name+'.'+k+' must be text');
    }
    if(own&&(!own.xhigh&&/xhigh/i.test(r.model??'')||CLAUDE_ALIAS.test(r.model??'')))fail('routes.'+name+'.model is not an allowed '+c.provider+' model');
    if(own?.pattern&&r.model!==undefined&&!own.pattern.test(r.model))fail('routes.'+name+'.model must look like provider/model');
  }
  const effort=provider.effortIfSet&&raw.effort===undefined?undefined:c.effort;
  c.routes=Object.fromEntries(Object.entries({...ROUTES,...c.routes}).map(([name,r])=>[name,{model:c.model,effort,...provider.routes?.[name],...r}]));
  if(c.base!==undefined&&(typeof c.base!=='string'||!c.base||c.base.startsWith('-')))fail('base must be a branch or commit');
  if(['main','master'].includes(c.branch))fail('branch must not be '+c.branch+'; a chain works on its own branch');
  if(c.push!==false&&(typeof c.push!=='string'||!/^[\w][\w.\/-]*$/.test(c.push)))fail('push must be false or the name of a remote, such as origin');
  if(!isArgv(c.agent))fail('agent must be a list, such as [claude]');
  if(!Number.isInteger(c.handoffAt)||c.handoffAt<30000)fail('handoffAt must be a whole number of tokens, 30000 or more');
  if(c.spendCap!==false&&!(typeof c.spendCap==='number'&&c.spendCap>=.01&&c.spendCap<=100000))fail('spendCap must be false or an amount in US dollars, such as 10');
  if(c.spendCap&&!provider.cost)fail('spendCap works with Claude Code only; '+c.provider+' does not report what a session costs');
  for(const k of ['stepMinutes','reviewMinutes'])if(!(typeof c[k]==='number'&&c[k]>0&&c[k]<=1440))fail(k+' must be between 0 and 1440');
  for(const k of ['review','requireTests'])if(typeof c[k]!=='boolean')fail(k+' must be true or false');
  for(const k of ['setup','checks','final'])if(!Array.isArray(c[k])||!c[k].every(isArgv))fail(k+' must be a list of commands, such as [[npm, test]]');
  if(!Array.isArray(c.env)||!c.env.every(x=>/^[A-Za-z_]\w*$/.test(x)))fail('env must be a list of variable names');
  regex(c.testFiles,'chain.yaml: testFiles');
  if(!c.tests||typeof c.tests!=='object'||Array.isArray(c.tests))fail('tests must map a brief header to a command');
  c.tests=Object.fromEntries(Object.entries(c.tests).map(([key,t])=>{
    if(!/^[A-Z][A-Za-z]*$/.test(key)||HEADERS.includes(key))fail('tests.'+key+' is not a usable header name');
    for(const k of Object.keys(t??{}))if(!['run','cwd','match','minutes'].includes(k))fail('unknown setting tests.'+key+'.'+k);
    if(!isArgv(t?.run))fail('tests.'+key+'.run must be a list');
    const cwd=path.posix.normalize(String(t.cwd??'.').replaceAll('\\','/')).replace(/\/$/,'');
    if(path.posix.isAbsolute(cwd)||/^[A-Za-z]:/.test(cwd)||cwd.split('/').includes('..'))fail('tests.'+key+'.cwd must be inside the repository');
    if(t.match!==undefined)regex(t.match,'chain.yaml: tests.'+key+'.match');
    const minutes=t.minutes??10;
    if(!(typeof minutes==='number'&&minutes>0&&minutes<=1440))fail('tests.'+key+'.minutes must be between 0 and 1440');
    return [key,{run:t.run,cwd,match:t.match,minutes}];
  }));
  return c;
}

// Headers end at the first blank line. A later "Tests: ..." line is part of the task text.
export function parseBrief(name,text,config){
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/),head={};
  let i=0;
  for(;i<lines.length&&lines[i].trim();i++){
    const m=/^([A-Z][A-Za-z]*):\s*(.*)$/.exec(lines[i]);
    if(!m)throw new Error(name+': line '+(i+1)+' is not a "Name: value" header; leave a blank line before the task text');
    if(!HEADERS.includes(m[1])&&!Object.hasOwn(config.tests,m[1]))throw new Error(name+': unknown header '+m[1]+' (add it under tests: in chain.yaml)');
    if(head[m[1]]!==undefined)throw new Error(name+': header '+m[1]+' is given twice');
    head[m[1]]=m[2].trim();
  }
  if(!head.Commit)throw new Error(name+': needs a "Commit: message" header on top');
  if(!lines.slice(i).join('').trim())throw new Error(name+': has no task text');
  if(head.Model!==undefined&&!/^[A-Za-z0-9][\w.:\/-]*$/.test(head.Model))throw new Error(name+': Model is not valid');
  const own=PROVIDERS[config.provider].ownModel;
  if(own&&!own.xhigh&&/xhigh/i.test(head.Model??''))throw new Error(name+': Model must not be an xhigh one with provider '+config.provider);
  if(own&&CLAUDE_ALIAS.test(head.Model??''))throw new Error(name+': Model is a Claude Code name, not '+own.one+' one');
  if(own?.pattern&&head.Model!==undefined&&!own.pattern.test(head.Model))throw new Error(name+': Model must look like provider/model');
  if(head.Allowed!==undefined){if(!head.Allowed)throw new Error(name+': Allowed is empty');regex(head.Allowed,name+': Allowed')}
  const route=head.Route??'code';
  if(route==='review'||!Object.hasOwn(config.routes,route))throw new Error(name+': unknown Route '+route+'; use one of '+Object.keys(config.routes).filter(r=>r!=='review').join(', '));
  if(head.Review!==undefined&&!['yes','no'].includes(head.Review))throw new Error(name+': Review must be yes or no');
  const tests={};
  for(const key of Object.keys(config.tests)){
    tests[key]=(head[key]??'').split(/\s+/).filter(Boolean);
    for(const p of tests[key])if(!/^[^-][^\s"'`]*$/.test(p)||!/[./]/.test(p))throw new Error(name+': '+key+' must list test files, found "'+p+'"');
  }
  return {name,text,commit:head.Commit,allowed:head.Allowed,route,model:head.Model??config.routes[route].model,effort:config.routes[route].effort,review:head.Review?head.Review==='yes':config.review&&route!=='light',requireTests:config.requireTests&&route!=='light',tests,hash:createHash('sha256').update(text).digest('hex')};
}

export function readBriefs(folder,config){
  const briefs=[],errors=[];
  for(const file of fs.readdirSync(folder).filter(f=>/^\d[\w.-]*\.md$/.test(f)).sort()){
    const name=file.slice(0,-3),text=fs.readFileSync(path.join(folder,file),'utf8');
    try{briefs.push(parseBrief(name,text,config))}catch(e){errors.push(e.message)}
  }
  return {briefs,errors};
}

export const RULES=`You are the implementer in an unattended run. Nobody can answer questions. Work only in the current directory.
- Do only the task below, with the smallest change that fully solves it. Match the surrounding code.
- Check each claim in the task against the code first. Never invent work.
- Write or update a test that fails without your change. Never delete, skip or weaken an existing test.
- Run only the tests that cover your change, never the full suite. The runner does the final check.
- Run commands in the foreground. Do not leave servers or background jobs running.
- Do not commit, stage, stash, switch branch, push or change git settings. Leave the change in the working tree; the runner commits it.
- Do not read or print secrets. Do not claim a result you did not see.
- End with at most 10 lines: the cause, what changed, and what you tested.
`;
export const REVIEW=`You are the reviewer in an unattended run. Read only: do not edit, stage, commit or push. The tests named for this task already passed.
Read the change with \`git diff --cached\` and the code it connects to. Look for real defects only: behaviour that differs from the task or
breaks something else, data exposed to the wrong person, a failure shown as success, a test that was weakened or proves nothing. Skip style.
For each finding give the file, the line, the input that breaks it, and the wrong result.
The last line must be your verdict: the word VERDICT, a colon, a space, then PASS or FIX. Use FIX only for a real defect. Write it once.
`;
export function promptFile(folder,file,fallback){
  const p=path.join(folder,file);
  return fs.existsSync(p)?fs.readFileSync(p,'utf8'):fallback;
}

export function initFolder(folder){
  if(fs.existsSync(path.join(folder,'chain.yaml')))throw new Error('chain.yaml already exists in '+folder);
  fs.mkdirSync(folder,{recursive:true});
  let remote='';try{remote=git(folder,'remote').split(/\r?\n/).includes('origin')?'origin':''}catch{} // not in a repository yet
  const put=(f,t)=>{const p=path.join(folder,f);if(!fs.existsSync(p))fs.writeFileSync(p,t)};
  put('chain.yaml',`version: 1
# provider: claude, codex, opencode, copilot, gemini or agy. Only claude takes helper and spendCap. For another one,
# put its own model name below (copilot can do without: remove the model line).
provider: claude
model: sonnet
effort: medium
# A brief picks a route with "Route: ui". Built in: code (the model above), ui (same model, high effort), light (haiku).
# routes:
#   review: {model: opus}
# A cheaper model that reads long files and runs tests for the main session, and answers briefly. false turns it off.
# helper: haiku
# A second session reviews every brief, except those with "Route: light". It costs one more session per task.
# "Review: no" or "Review: yes" in a brief overrides this. false turns reviews off.
review: true
# Refuse a change that adds or changes no test, except with "Route: light". Use false if the project has no tests.
requireTests: true
# Start a fresh session when one reaches this many tokens of context.
handoffAt: 130000
# Pause the chain when its sessions have cost this many US dollars, counted at API list prices. false means no cap.
spendCap: false
# After every task, save this chain's own branches to a remote, so a dead computer does not lose them.
# Never the default branch, never forced. false keeps everything on this computer.
push: ${remote||'false'}
# Commands run without a shell. Prepare a new worktree once:
# setup: [[npm, ci]]
# Turn a brief header into a test command. Files named in the header are added to it.
# "match" also adds test files the agent changed.
# tests:
#   Tests: {run: [node, --test], cwd: ., match: '\\.test\\.js$'}
# checks run once per task, just before its commit. final runs once, after the last task.
# For speed, keep checks short and put the full suite in final:
# checks: [[npm, run, lint]]
# final: [[npm, test], [npm, run, build]]
`);
  put('_rules.md',RULES);put('_review.md',REVIEW);
  put('01-example.md.txt',`Commit: fix(cart): total includes the delivery fee
Allowed: ^(src/cart|test/cart)

The cart total in src/cart/total.js leaves out the delivery fee. Add it, with a test for an order that has a fee and one that does not.
`);
}
