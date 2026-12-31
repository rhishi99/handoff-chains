import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {setup,clock,git,brief,PASS} from '../test-support/chain-setup.mjs';

test('a limit that resets after the stop time ends the run and keeps the brief',async t=>{
  const x=setup(t,[{limit:{text:'limit reached',resetsAt:Math.floor(Date.now()/1000)+7200}},{write:{'a.txt':'a\n'}},PASS]);
  const s=await x.run({until:Date.now()+3600000});
  assert.equal(s.status,'time-up');assert.equal(s.steps['01-a'].passes,0);
  assert.equal((await x.run()).steps['01-a'].status,'landed');
});

test('repeated agent failures pause the chain instead of parking everything',async t=>{
  const c=clock(t),x=setup(t,Array(3).fill({fail:'Please run /login'}),{briefs:{'01-a':brief(),'02-b':brief('b')}});
  const s=await x.run({sleep:c.sleep,poll:600000});
  assert.equal(s.status,'agent-failed');assert.match(s.message,/login/);assert.equal(x.calls(),3);
  assert.equal(Object.values(s.steps).filter(y=>y.status==='parked').length,0);
});

test('a stopped step continues with its work; a commit made just before a crash is kept',async t=>{
  const x=setup(t,[{write:{'a.txt':'half\n'},hang:true},{write:{'a.txt':'whole\n'}},PASS]);
  const stop=new AbortController(),running=x.run({signal:stop.signal});
  while(!fs.existsSync(path.join(x.wt,'a.txt')))await new Promise(r=>setTimeout(r,50));
  stop.abort();assert.equal((await running).status,'stopped');
  const file=path.join(x.folder,'logs/state.json'),before=JSON.parse(fs.readFileSync(file,'utf8'));
  const s=await x.run();
  assert.match(x.prompt(1),/was interrupted/);assert.equal(s.steps['01-a'].status,'landed');
  fs.writeFileSync(file,JSON.stringify(before)); // as if the state was never saved after the commit
  const again=await x.run();
  assert.equal(again.steps['01-a'].status,'landed');assert.equal(x.calls(),3);assert.equal(git(x.wt,'rev-list','--count','HEAD'),'2');
});

test('already done and blocked are told apart from parked',async t=>{
  const blocked={answer:'RESULT: BLOCKED needs the API first'};
  const x=setup(t,[{answer:'RESULT: ALREADY DONE'},blocked,blocked],{briefs:{'01-a':brief(),'02-b':brief('b')}});
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'already-done');assert.equal(s.steps['02-b'].status,'blocked');
  assert.equal(s.steps['02-b'].note,'needs the API first');assert.equal(x.calls(),3);
});
