import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {setup,clock,git,brief,PASS,fakeAgy} from '../test-support/chain-setup.mjs';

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
  fs.writeFileSync(file,JSON.stringify({...before,steps:{...before.steps,'01-a':{...before.steps['01-a'],handoff:'stale note'}}})); // as if the state was never saved after the commit
  const again=await x.run();
  assert.equal(again.steps['01-a'].status,'landed');assert.equal(again.steps['01-a'].handoff,undefined);assert.equal(x.calls(),3);assert.equal(git(x.wt,'rev-list','--count','HEAD'),'2');
});

test('already done and blocked are told apart from parked',async t=>{
  const blocked={answer:'RESULT: BLOCKED needs the API first'};
  const x=setup(t,[{answer:'RESULT: ALREADY DONE'},blocked,blocked],{briefs:{'01-a':brief(),'02-b':brief('b')}});
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'already-done');assert.equal(s.steps['02-b'].status,'blocked');
  assert.equal(s.steps['02-b'].note,'needs the API first');assert.equal(x.calls(),3);
});

test('an agy quota error is waited out; the same words in a successful answer are not a limit',async t=>{
  const c=clock(t),x=setup(t,[{fail:'429 RESOURCE_EXHAUSTED: quota exceeded'},{write:{'a.txt':'a\n'},answer:'added the quota and credit fields'},PASS],
    {program:fakeAgy,config:'provider: agy\nmodel: gemini-test-medium\n'});
  const s=await x.run({sleep:c.sleep,poll:600000});
  assert.equal(s.status,'complete');assert.equal(s.steps['01-a'].status,'landed');
  assert.equal(s.limits.length,1);assert.equal(x.calls(),3);assert.ok(c.skipped()>=590000);
});

// Every wording must be waited out: an earlier script missed one and parked 44 entries in a night.
const MESSAGES=["You've hit your 5-hour limit","You've hit your 5-hour limit · resets 4am (Etc/UTC)","You've hit your weekly limit",
  "You've hit your limit",'Claude usage limit reached','session limit reached','rate limit','overloaded','API Error: 429 Too Many Requests','API Error: 529'];
const PROVIDERS={
  claude:{options:{},limit:text=>({limit:{text}})},
  agy:{options:{program:fakeAgy,config:'provider: agy\nmodel: gemini-test-medium\n'},limit:text=>({fail:text})},
};
/** A sleep that does not wait and records what the queue held at that moment. */
function watch(t,x){
  const c=clock(t),seen=[];
  return {seen,poll:600000,sleep:async ms=>{
    const s=JSON.parse(fs.readFileSync(path.join(x.folder,'logs/state.json'),'utf8')),{status,passes}=s.steps['01-a'];
    seen.push({status,passes});await c.sleep(ms);
  }};
}
function kept(s,seen,limits){
  assert.equal(s.limits.length,limits);assert.ok(seen.length>=limits,'slept for each limit');
  for(const y of seen)assert.deepEqual(y,{status:'running',passes:0});
  assert.equal(s.status,'complete');assert.equal(s.steps['01-a'].status,'landed');assert.equal(s.steps['01-a'].passes,1);
}

for(const [name,p] of Object.entries(PROVIDERS))for(const message of MESSAGES)test(name+' keeps the brief on: '+message,async t=>{
  // The limit hits after half of the work, which must not be judged as a finished attempt.
  const x=setup(t,[{write:{'a.txt':'half\n'},...p.limit(message)},{write:{'a.txt':'whole\n'}},PASS],p.options),w=watch(t,x);
  const s=await x.run(w);
  kept(s,w.seen,1);assert.equal(x.calls(),3);assert.match(x.prompt(1),/# Your task[\s\S]*Create a\.txt/);
  assert.equal(git(x.wt,'show','HEAD:a.txt'),'whole');
});

for(const [name,p] of Object.entries(PROVIDERS))test(name+' loses nothing on several limits in a row, also during the review',async t=>{
  const limits=n=>MESSAGES.slice(0,n).map(p.limit);
  const x=setup(t,[...limits(5),{write:{'a.txt':'a\n'}},...limits(5),PASS],p.options),w=watch(t,x);
  const s=await x.run(w);
  kept(s,w.seen,10);assert.equal(x.calls(),12);assert.equal(s.steps['01-a'].note,'');
});

test('an answer about rate limits and a failing test that says "rate limit" are not limits',async t=>{
  const talk="I handle the rate limit: 429, 529, overloaded, You've hit your limit.";
  const x=setup(t,[{write:{'a.txt':'BROKEN\n'},answer:talk},{write:{'a.txt':'a\n'},answer:talk}],{config:'review: false\n'}),w=watch(t,x);
  fs.writeFileSync(path.join(x.repo,'check.cjs'),"if(require('fs').readFileSync('a.txt','utf8').includes('BROKEN')){console.error('rate limit 429');process.exit(1)}\n");
  git(x.repo,'commit','-q','-a','-m','check');
  const s=await x.run(w);
  assert.equal(s.limits.length,0);assert.equal(w.seen.length,0);assert.equal(s.steps['01-a'].status,'landed');
  assert.equal(x.calls(),2);assert.match(x.prompt(1),/this check failed[\s\S]*rate limit 429/);
});
