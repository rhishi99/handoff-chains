import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup,clock,git,brief,PASS} from '../test-support/chain-setup.mjs';

test('starts a fresh session before the context gets too large and passes the work on',async t=>{
  const x=setup(t,[{write:{'a.txt':'half\n'},context:131000,notes:'half done, second half next',hang:true},{write:{'a.txt':'whole\n'}},PASS]);
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'landed');assert.equal(s.steps['01-a'].sessions,3);assert.equal(s.steps['01-a'].peak,131000);
  assert.match(x.prompt(1),/earlier session worked on this[\s\S]*half done, second half next/);
  assert.equal(git(x.wt,'show','HEAD:a.txt'),'whole');
});

test('a task that keeps filling sessions is parked with that reason',async t=>{
  const big={write:{'a.txt':'part\n'},context:140000,hang:true};
  const x=setup(t,Array(8).fill(big));const s=await x.run();
  assert.equal(s.steps['01-a'].status,'parked');assert.match(s.steps['01-a'].note,/too large/);
});

test('the real 5-hour limit message loses no brief; a known reset time is used',async t=>{
  const c=clock(t),reset=Math.floor(c.start/1000)+7200;
  const x=setup(t,[{limit:{text:"You've hit your 5-hour limit · resets 4am (Etc/UTC)"}},{limit:{text:"You've hit your 5-hour limit · resets 4am (Etc/UTC)",resetsAt:reset}},
    {write:{'a.txt':'a\n'}},PASS,{write:{'b.txt':'b\n'}},PASS],{briefs:{'01-a':brief(),'02-b':brief('b')}});
  const s=await x.run({sleep:c.sleep,poll:600000});
  assert.equal(s.status,'complete');assert.deepEqual(Object.values(s.steps).map(y=>[y.status,y.passes]),[['landed',1],['landed',1]]);
  assert.equal(s.limits.length,2);assert.ok(Date.now()>=reset*1000,'waited for the reset');
});
