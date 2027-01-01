import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {loadConfig,parseBrief,initFolder,readBriefs} from '../src/chain/briefs.js';
import {runChain,parseUntil} from '../src/chain/runner.js';
import {setup,git,brief,bin,fake,PASS} from '../test-support/chain-setup.mjs';

test('a failed check goes back once with its output, then parks on a branch, then gets a second pass',async t=>{
  const bad={write:{'a.txt':'BROKEN\n'}};
  const x=setup(t,[bad,bad,{write:{'b.txt':'b\n'}},bad,{write:{'a.txt':'good\n'}}],{config:'review: false\n',briefs:{'01-a':brief(),'02-b':brief('b')}});
  const s=await x.run();
  assert.match(x.prompt(1),/this check failed[\s\S]*found broken text/);
  assert.equal(s.steps['02-b'].status,'landed');assert.equal(s.steps['01-a'].status,'landed');assert.equal(s.steps['01-a'].passes,2);
  const parked=git(x.repo,'branch','--list','parked/*');assert.match(parked,/parked\/chain-chain-01-a-/);
});

test('pushing is switched off, also by address and when the remote has its own push address',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'},git:['push','origin','HEAD:refs/heads/leak']},{...PASS,git:['push','https://example.invalid/x.git','HEAD']}]);
  git(x.repo,'config','remote.origin.pushurl',x.remote);
  process.env.ANTHROPIC_API_KEY='test-value';t.after(()=>{delete process.env.ANTHROPIC_API_KEY});
  await x.run();
  assert.doesNotMatch(fs.readFileSync(path.join(x.play,'git-0.txt'),'utf8'),/^0\n/);
  assert.match(fs.readFileSync(path.join(x.play,'git-1.txt'),'utf8'),/disabled/);
  assert.equal(git(x.remote,'branch','--list'),'');
  const env=JSON.parse(fs.readFileSync(path.join(x.play,'env-0.json'),'utf8'));
  assert.equal(env.ANTHROPIC_API_KEY,undefined);assert.equal(env.GH_TOKEN,'blocked');
});

test('two chains in one repository run at the same time',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'}},PASS]),play=path.join(x.root,'play2'),folder=path.join(x.root,'second');
  fs.mkdirSync(play);fs.mkdirSync(folder);
  fs.writeFileSync(path.join(play,'script.json'),JSON.stringify([{write:{'b.txt':'b\n'}},PASS]));
  fs.writeFileSync(path.join(folder,'chain.yaml'),`agent: [node, ${JSON.stringify(fake)}, ${JSON.stringify(play)}]\nrequireTests: false\n`);
  fs.writeFileSync(path.join(folder,'01-b.md'),brief('b'));
  const [a,b]=await Promise.all([x.run(),runChain(folder,{repo:x.repo,worktree:path.join(x.root,'wt2'),quiet:true})]);
  assert.equal(a.steps['01-a'].status,'landed');assert.equal(b.steps['01-b'].status,'landed');
  assert.equal(git(x.repo,'branch','--list','chain/*').split('\n').length,2);
});

test('refuses the main checkout, foreign changes and a missing permission',async t=>{
  const x=setup(t,[]);
  await assert.rejects(x.run({worktree:x.repo}),/main checkout/);
  git(x.repo,'worktree','add','-q','-b','chain/chain',x.wt);fs.writeFileSync(path.join(x.wt,'mine.txt'),'owner work\n');
  await assert.rejects(x.run(),/did not make/);assert.equal(fs.readFileSync(path.join(x.wt,'mine.txt'),'utf8'),'owner work\n');
  const r=spawnSync(process.execPath,[bin,'run',x.folder],{encoding:'utf8'});
  assert.equal(r.status,1);assert.match(r.stderr,/--allow-agent/);assert.equal(x.calls(),0);
});

test('briefs: header rules, prose after the blank line, clear errors',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chain-brief-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const folder=path.join(dir,'x');initFolder(folder);
  fs.renameSync(path.join(folder,'01-example.md.txt'),path.join(folder,'01-example.md'));
  assert.deepEqual(readBriefs(folder,loadConfig(folder)).errors,[]);
  fs.writeFileSync(path.join(folder,'chain.yaml'),'tests:\n  Tests: {run: [node, --test]}\n');const c=loadConfig(folder);
  assert.deepEqual(parseBrief('1','Commit: x\nTests: test/a.js test/b.js\n\nDo it\nTests: run them all',c).tests.Tests,['test/a.js','test/b.js']);
  for(const [text,error] of [['Do it',/header/],['Commit: x\n\n',/no task text/],['Commit: x\nTests: run everything\n\nDo',/must list test files/],['Commit: x\nVitest: a.js\n\nDo',/unknown header/],['Commit: x\nAllowed: (\n\nDo',/not a valid pattern/],['Commit: x\nTests: a.js\nTests: b.js\n\nDo',/twice/]])
    assert.throws(()=>parseBrief('1',text,c),error);
  fs.writeFileSync(path.join(folder,'chain.yaml'),'branch: main\n');assert.throws(()=>loadConfig(folder),/must not be main/);
  const noon=new Date(2027,0,1,12).getTime();assert.equal(parseUntil('08:00',noon),new Date(2027,0,2,8).getTime());assert.throws(()=>parseUntil('soon'),/needs a time/);
});

test('status --json returns valid JSON before a chain has started',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chain-status-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const folder=path.join(dir,'night');initFolder(folder);
  const r=spawnSync(process.execPath,[bin,'status',folder,'--json'],{encoding:'utf8'});
  assert.equal(r.status,0);
  assert.deepEqual(JSON.parse(r.stdout),{status:'not-started'});
});

test('a brief parked twice in the same second keeps both versions',async t=>{
  const x=setup(t,['1','2','3','4'].map(n=>({write:{'a.txt':'BROKEN '+n+'\n'}})),{config:'review: false\n'});
  t.mock.method(Date.prototype,'toISOString',()=>'2027-01-01T00:00:00.000Z');
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'parked');assert.equal(s.parked.length,2);
  assert.deepEqual(s.parked.map(b=>git(x.wt,'show',b+':a.txt')),['BROKEN 2','BROKEN 4']);
});
