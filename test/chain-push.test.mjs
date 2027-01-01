import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {loadConfig,initFolder} from '../src/chain/briefs.js';
import {reportText} from '../src/chain/report.js';
import {setup,git,brief,PASS,fakeAgy} from '../test-support/chain-setup.mjs';

const good={write:{'a.txt':'a\n'}},bad={write:{'b.txt':'BROKEN\n'}};
const remoteBranches=x=>git(x.remote,'for-each-ref','--format=%(refname:short)','refs/heads').split('\n').filter(Boolean);
const publishMain=x=>{git(x.repo,'push','-q','origin','main');git(x.remote,'symbolic-ref','HEAD','refs/heads/main')};

test('landed and parked work is saved to the remote, while the agent still cannot push',async t=>{
  const x=setup(t,[{...good,git:['push','origin','HEAD:refs/heads/leak']},PASS,bad,bad,bad,bad],{config:'push: origin\n',briefs:{'01-a':brief(),'02-b':brief('b')}});
  publishMain(x);const main=git(x.remote,'rev-parse','main');
  await x.run();
  const names=remoteBranches(x);
  assert.equal(git(x.remote,'rev-parse','chain/chain'),git(x.repo,'rev-parse','chain/chain'));
  assert.equal(names.filter(n=>n.startsWith('parked/')).length,2);
  assert.ok(!names.includes('leak'));assert.equal(git(x.remote,'rev-parse','main'),main);
  assert.match(x.report(),/Pushed to `origin`: `chain\/chain`/);
});

test('without the setting nothing is pushed',async t=>{
  const x=setup(t,[good,PASS]);publishMain(x);await x.run();
  assert.deepEqual(remoteBranches(x),['main']);assert.match(x.report(),/Nothing was pushed/);
});

test('a failed push does not stop the chain, is reported, and is tried again',async t=>{
  const x=setup(t,[good,PASS],{config:'push: origin\n'});
  const s=await x.run(); // the remote is empty: our branch would become its default
  assert.equal(s.status,'complete');assert.equal(s.steps['01-a'].status,'landed');assert.match(s.push.error,/empty/);
  assert.match(x.report(),/push FAILED/);assert.deepEqual(remoteBranches(x),[]);
  publishMain(x);await x.run();
  assert.ok(remoteBranches(x).includes('chain/chain'));assert.doesNotMatch(x.report(),/FAILED/);
});

test('refuses the default branch of the remote and never overwrites other commits',async t=>{
  const x=setup(t,[good,PASS],{config:'push: origin\n'});publishMain(x);
  git(x.repo,'checkout','-q','-b','other');git(x.repo,'commit','-q','--allow-empty','-m','someone else');
  git(x.repo,'push','-q','origin','other:chain/chain');git(x.repo,'checkout','-q','main');
  const theirs=git(x.remote,'rev-parse','chain/chain');
  assert.ok((await x.run()).push.error);assert.equal(git(x.remote,'rev-parse','chain/chain'),theirs);
  git(x.remote,'symbolic-ref','HEAD','refs/heads/chain/chain');
  assert.match((await x.run()).push.error,/default branch/);
});

test('a missing remote is refused before any work, and init picks the value',async t=>{
  const x=setup(t,[good,PASS],{config:'push: backup\n'});
  await assert.rejects(x.run(),/no such remote/);assert.equal(x.calls(),0);
  const made=path.join(x.repo,'chains/new');initFolder(made);assert.equal(loadConfig(made).push,'origin');
  git(x.repo,'remote','remove','origin');
  const local=path.join(x.repo,'chains/local');initFolder(local);assert.equal(loadConfig(local).push,false);
  fs.writeFileSync(path.join(x.folder,'chain.yaml'),'push: true\n');assert.throws(()=>loadConfig(x.folder),/push must be/);
});

test('provider agy with push saves landed and parked work while keeping agy and notes isolated',async t=>{
  const x=setup(t,[{...good,write:{...good.write,'.handoff/CURRENT.md':'LOCAL NOTE\n'},git:['push','origin','HEAD:refs/heads/leak']},PASS,bad,bad,bad,bad],
    {program:fakeAgy,config:'provider: agy\nmodel: gemini-test-medium\npush: origin\n',briefs:{'01-a':brief(),'02-b':brief('b')}});
  publishMain(x);const main=git(x.remote,'rev-parse','main');
  const s=await x.run();
  const names=remoteBranches(x);
  assert.equal(s.steps['01-a'].status,'landed');
  assert.equal(s.steps['01-a'].peak,null);
  assert.equal(s.steps['02-b'].status,'parked');
  assert.equal(git(x.remote,'rev-parse','chain/chain'),git(x.repo,'rev-parse','chain/chain'));
  assert.equal(git(x.remote,'ls-tree','-r','--name-only','chain/chain','.handoff'),'');
  assert.equal(names.filter(n=>n.startsWith('parked/')).length,2);
  assert.ok(!names.includes('leak'));
  assert.equal(git(x.remote,'rev-parse','main'),main);
  assert.match(x.report(),/Largest context: unknown \(agy reports no token counts\)/);
  assert.match(x.report(),/Pushed to `origin`: `chain\/chain`/);
});

test('report hides a push error recorded for a different remote',()=>{
  const state={name:'chain',status:'complete',message:null,branch:'chain/chain',worktree:'/tmp/wt',startedAt:'2027-01-01T00:00:00.000Z',steps:{},limits:[],push:{remote:'origin',saved:{},error:'origin is empty'}};
  assert.match(reportText(state,{provider:'claude',handoffAt:130000,push:'origin'}),/push FAILED/);
  assert.match(reportText(state,{provider:'claude',handoffAt:130000,push:'backup'}),/Nothing was pushed\./);
  assert.doesNotMatch(reportText(state,{provider:'claude',handoffAt:130000,push:'backup'}),/origin is empty/);
});
