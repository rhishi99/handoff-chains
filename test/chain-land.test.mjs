import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {setup,git,brief,PASS,FIX} from '../test-support/chain-setup.mjs';

test('lands reviewed work on its own branch and leaves the main checkout alone',async t=>{
  const x=setup(t,[{write:{'a.txt':'hello\n'},context:61000},PASS],{config:'final: [[node, check.cjs]]\n'});
  const s=await x.run();
  assert.equal(s.status,'complete');assert.equal(s.steps['01-a'].status,'landed');assert.equal(s.steps['01-a'].note,'');
  assert.equal(git(x.wt,'log','-1','--format=%s'),'feat: add a');assert.equal(git(x.wt,'status','--porcelain'),'');
  assert.equal(git(x.wt,'show','--name-only','--format=','HEAD'),'a.txt');
  assert.equal(git(x.repo,'rev-list','--count','main'),'1');assert.equal(git(x.repo,'status','--porcelain'),'');
  assert.match(x.report(),/\| 01-a \| landed \| \w+ \| 2 \| 62k \|/);assert.match(x.report(),/Nothing was pushed/);
});

test('review points get one repair; a repair that breaks the checks is undone',async t=>{
  const x=setup(t,[{write:{'a.txt':'first\n'}},FIX,{write:{'a.txt':'second\n'}},{write:{'b.txt':'fine\n'}},FIX,{write:{'b.txt':'BROKEN\n'}}],{briefs:{'01-a':brief(),'02-b':brief('b')}});
  const s=await x.run();
  assert.match(x.prompt(2),/a\.txt:1 is wrong/);
  assert.equal(git(x.wt,'show','HEAD~1:a.txt'),'second');assert.equal(s.steps['01-a'].note,'review fixes applied, not reviewed again');
  assert.equal(git(x.wt,'show','HEAD:b.txt'),'fine');assert.equal(s.steps['02-b'].note,'review points still OPEN');
});

test('a reviewer cannot change the work',async t=>{
  const x=setup(t,[{write:{'a.txt':'mine\n'}},{...PASS,write:{'a.txt':'reviewer\n','extra.txt':'x\n'}}]);
  await x.run();
  assert.equal(git(x.wt,'show','HEAD:a.txt'),'mine');assert.equal(git(x.wt,'show','--name-only','--format=','HEAD'),'a.txt');
});

test('files outside Allowed and deleted tests are refused',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n','other.txt':'x\n'}},{remove:['other.txt','test/keep.txt']},{write:{'a.txt':'a\n'}},PASS]);
  const s=await x.run();
  assert.match(x.prompt(1),/outside the task[^\n]*other\.txt/);assert.equal(s.steps['01-a'].status,'landed');assert.equal(s.steps['01-a'].passes,2);
  assert.match(fs.readFileSync(path.join(x.folder,'logs/chain.log'),'utf8'),/Test files were deleted[^\n]*keep\.txt/);
});
