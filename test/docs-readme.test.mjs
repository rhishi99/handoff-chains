import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {win32} from 'node:path';
import {prepare} from '../tools/prepare-pages.mjs';
import {PROVIDERS} from '../src/chain/providers.js';

const root=fileURLToPath(new URL('..',import.meta.url));
const read=rel=>readFileSync(join(root,rel),'utf8');
const cli=(args,cwd=root)=>spawnSync(process.execPath,[join(root,'bin/handoff-chains.js'),...args],{cwd,encoding:'utf8'});

test('docs: nothing still says the package is missing from npm',()=>{
 for(const file of ['README.md','site/index.html','site/proof.html','docs/design/site-v7/page.html','docs/design/site-v7/index.html','docs/DISTRIBUTION.md','docs/workflows.md','CHANGELOG.md','skills/handoff-chains/SKILL.md','plugins/handoff-chains/skills/handoff-chains/SKILL.md'])
  assert.doesNotMatch(read(file),/not (yet )?(published )?on npm|not published\b|is not on npm/i,file);
 assert.match(read('README.md'),/npm install -g handoff-chains/);
 assert.match(read('site/index.html'),/<pre id="cmd">npm install -g <span class="nw">handoff-chains<\/span>/);
});

test('docs: README quickstart is one linear path that passes check',()=>{
 const readme=read('README.md');
 const order=['## Quick start','npm install -g handoff-chains','git clone https://github.com/rhishi99/handoff-chains','handoff-chains init chains/night','tests:','push: false','handoff-chains check chains/night','handoff-chains run chains/night --allow-agent'];
 let at=-1;
 for(const needle of order){const i=readme.indexOf(needle,at+1);assert.ok(i>at,needle+' should come after the previous step');at=i;}
 for(const needle of ['https://rhishi99.github.io/handoff-chains/','--until','--detach','skills/handoff-chains/SKILL.md','docs/PLUGINS.md','examples/chain/','## Troubleshooting','Windows, macOS and Linux'])
  assert.ok(readme.includes(needle),'README mentions '+needle);
 assert.ok(readme.indexOf('push: origin')<readme.indexOf('handoff-chains run chains/night --allow-agent'),'push default disclosed before run');
});

test('docs: the README first brief passes check once tests: is enabled',()=>{
 const readme=read('README.md');
 const brief=readme.match(/```md\n([\s\S]*?)```/)?.[1];
 assert.ok(brief&&/^Tests:/m.test(brief),'first brief example uses Tests:');
 const dir=mkdtempSync(join(tmpdir(),'hc-readme-'));
 try{
  const git=(...a)=>spawnSync('git',a,{cwd:dir,encoding:'utf8'});
  git('init','-q');git('-c','user.email=a@b','-c','user.name=t','commit','-q','--allow-empty','-m','init');
  const folder=join(dir,'chains','night');
  assert.equal(cli(['init',folder],dir).status,0);
  let yaml=readFileSync(join(folder,'chain.yaml'),'utf8');
  yaml=yaml.replace(/^# tests:\n#   Tests:/m,'tests:\n  Tests:');
  assert.match(yaml,/^tests:\n  Tests:/m,'generated chain.yaml has the commented tests: block');
  writeFileSync(join(folder,'chain.yaml'),yaml);
  writeFileSync(join(folder,'01-delivery-fee.md'),brief);
  const checked=cli(['check',folder],dir);
  assert.equal(checked.status,0,checked.stdout+checked.stderr);
  assert.match(checked.stdout,/^ok\s+01-delivery-fee/m);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('help: shows the package version and says when chains push',()=>{
 const version=JSON.parse(read('package.json')).version;
 for(const args of [['--help'],['check','--help']]){
  const help=cli(args).stdout;
  assert.ok(help.startsWith('Handoff Chains '+version+'\n'),args+' header: '+help.split('\n')[0]);
  assert.doesNotMatch(help,/never pushes or publishes/);
  assert.match(help,/push: origin/);
 }
});

test('proof: push wording matches the push setting, and macOS is no longer called unverified',()=>{
 const proof=read('site/proof.html');
 assert.doesNotMatch(proof,/Nothing is automatically pushed or published/);
 assert.match(proof,/push: origin/);
 assert.doesNotMatch(proof,/macOS remains unverified/);
});

test('pages: an output folder on another Windows drive counts as outside the source',()=>{
 // Windows CI checks out on D: and puts the temp folder on C:. relative() then returns an absolute path.
 const r=win32.relative('D:\\a\\handoff-chains\\handoff-chains\\site','C:\\Users\\runner\\AppData\\Local\\Temp\\hc-site-pages-x\\output');
 assert.ok(win32.isAbsolute(r),r);
 const source=read('tools/prepare-pages.mjs');
 assert.match(source,/!isAbsolute\(r\)/,'prepare() must treat an absolute relative() result as outside');
 const dir=mkdtempSync(join(tmpdir(),'hc-pages-inside-'));
 try{
  mkdirSync(join(dir,'site'));writeFileSync(join(dir,'site','index.html'),'<html></html>');
  assert.throws(()=>prepare({source:join(dir,'site'),output:join(dir,'site','out'),baseUrl:'https://example.com/',repository:'https://github.com/example/repo'}),/new directory/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('docs: every provider is in the agents table, the --allow-agent message and the chain.yaml template',()=>{
 const section=read('docs/chains.md').split('## Agents')[1]??'';
 const message=cli(['run','examples/chain']).stderr;
 const dir=mkdtempSync(join(tmpdir(),'hc-agents-'));
 try{
  assert.equal(cli(['init',dir]).status,0);
  const template=readFileSync(join(dir,'chain.yaml'),'utf8').split(/^provider: claude/m)[0];
  for(const name of Object.keys(PROVIDERS)){
   assert.ok(section.includes('| `'+name+'`'),name+' row in the table');
   assert.match(message,new RegExp('\\b'+name+'\\b'),name+' in the message');
   assert.match(template,new RegExp('\\b'+name+'\\b'),name+' in the template');
  }
 }finally{rmSync(dir,{recursive:true,force:true})}
 assert.match(read('README.md'),/docs\/chains\.md#agents/);
});

test('docs: the Copilot reviewer is described as losing its edit tools, not as unable to write',()=>{
 const chains=read('docs/chains.md'); // --deny-tool write leaves the shell allowed
 assert.doesNotMatch(chains,/cannot write files/);
 assert.match(chains,/^\| `copilot`.*The reviewer runs without its edit tools\./m);
 assert.match(chains,/undoes any change it makes in the worktree/);
});
