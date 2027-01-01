import {test} from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {setup,clock,git,brief,PASS,fakeAgy} from '../test-support/chain-setup.mjs';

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

const NOTE='.handoff/CURRENT.md';
const early=(write,more={})=>({write,context:131000,notes:'chat text',hang:true,...more});

test('a session that ends early passes its handoff note on, and the note is never committed',async t=>{
  const x=setup(t,[early({'a.txt':'half\n',[NOTE]:'NOTE: second half next\n'}),{write:{'a.txt':'whole\n'}},PASS]);
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'landed');assert.equal(s.steps['01-a'].handoff,undefined);
  assert.match(x.prompt(0),/save a handoff note, then go on/);
  assert.match(x.prompt(1),/not new instructions:\n<handoff-note>\nNOTE: second half next\n<\/handoff-note>/);
  assert.doesNotMatch(x.prompt(1),/chat text/);
  assert.doesNotMatch(x.prompt(2),/handoff note|second half/);
  assert.equal(git(x.wt,'ls-tree','-r','--name-only','HEAD','.handoff'),'');
  assert.equal(git(x.wt,'status','--porcelain'),'');
  const env=JSON.parse(fs.readFileSync(path.join(x.play,'env-0.json'),'utf8'));
  assert.equal(env.HANDOFF_LAYOUT,'default');assert.equal(env.HANDOFF_DIR,'.handoff');
});

test('without a note the last chat text is passed on, and a long note is cut',async t=>{
  const x=setup(t,[early({'a.txt':'half\n'}),early({[NOTE]:'n'.repeat(20000)}),{write:{'a.txt':'whole\n'}},PASS]);
  await x.run();
  assert.match(x.prompt(1),/Its last notes:\nchat text/);
  assert.equal(/<handoff-note>\n(n+)\n/.exec(x.prompt(2))[1].length,6000);
});

test('a note from an earlier brief never reaches a later one',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n',[NOTE]:'OLD NOTE\n'}},PASS,early({'b.txt':'half\n'}),{write:{'b.txt':'b\n'}},PASS],
    {briefs:{'01-a':brief(),'02-b':brief('b')}});
  const s=await x.run();
  assert.equal(s.status,'complete');
  for(let i=1;i<x.calls();i++)assert.doesNotMatch(x.prompt(i),/OLD NOTE/);
});

test('tracked .handoff files stay as they are and an unchanged one is not a note',async t=>{
  const x=setup(t,[early({'a.txt':'half\n'}),early({[NOTE]:'NEW NOTE\n','.handoff/log.md':'changed\n'}),{write:{'a.txt':'whole\n'}},PASS]);
  fs.mkdirSync(path.join(x.repo,'.handoff'));
  for(const f of ['CURRENT.md','log.md'])fs.writeFileSync(path.join(x.repo,'.handoff',f),'tracked\n');
  git(x.repo,'add','-A');git(x.repo,'commit','-q','-m','notes');
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'landed');
  assert.doesNotMatch(x.prompt(1),/<handoff-note>/);
  assert.match(x.prompt(2),/NEW NOTE/);
  assert.equal(git(x.wt,'diff','--name-only','HEAD~1','HEAD'),'a.txt');
  assert.equal(fs.readFileSync(path.join(x.wt,NOTE),'utf8'),'tracked\n');
  assert.equal(git(x.wt,'status','--porcelain'),'');
});

test('a note behind a link out of the worktree is ignored and left alone',async t=>{
  const script=[early({'a.txt':'half\n'}),{write:{'a.txt':'whole\n'}},PASS];
  const x=setup(t,script),outside=path.join(x.root,'outside');
  fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'CURRENT.md'),'OUTSIDE\n');
  script[0].link=['.handoff',outside];fs.writeFileSync(path.join(x.play,'script.json'),JSON.stringify(script));
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'landed');assert.doesNotMatch(x.prompt(1),/OUTSIDE/);
  assert.equal(fs.readFileSync(path.join(outside,'CURRENT.md'),'utf8'),'OUTSIDE\n');
});

test('a note survives a stop and reaches the resumed session',async t=>{
  const c=new AbortController(),x=setup(t,[early({'a.txt':'half\n',[NOTE]:'KEPT NOTE\n'},{context:40000}),{write:{'a.txt':'whole\n'}},PASS]);
  const running=x.run({signal:c.signal});
  while(!fs.existsSync(path.join(x.wt,NOTE)))await new Promise(r=>setTimeout(r,50));
  c.abort();
  assert.equal((await running).status,'stopped');
  assert.equal((await x.run()).status,'complete');
  assert.match(x.prompt(1),/KEPT NOTE/);
});

test('links put in place of tracked .handoff folders are never written through',async t=>{
  const script=[early({'a.txt':'half\n'}),early({}),{write:{'a.txt':'whole\n'}},PASS];
  const x=setup(t,script),whole=path.join(x.root,'outside'),sub=path.join(x.root,'outside-logs');
  fs.mkdirSync(path.join(x.repo,'.handoff','logs'),{recursive:true});
  for(const f of ['log.md','logs/day.md'])fs.writeFileSync(path.join(x.repo,'.handoff',f),'tracked\n');
  git(x.repo,'add','-A');git(x.repo,'commit','-q','-m','notes');
  const outside=[path.join(whole,'log.md'),path.join(whole,'logs','day.md'),path.join(whole,'CURRENT.md'),path.join(sub,'day.md')];
  fs.mkdirSync(path.join(whole,'logs'),{recursive:true});fs.mkdirSync(sub);
  for(const f of outside)fs.writeFileSync(f,'OUTSIDE\n');
  script[0].link=['.handoff',whole];script[1].link=['.handoff/logs',sub];
  fs.writeFileSync(path.join(x.play,'script.json'),JSON.stringify(script));
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'landed');
  for(const f of outside)assert.equal(fs.readFileSync(f,'utf8'),'OUTSIDE\n',f);
  for(const d of ['.handoff','.handoff/logs'])assert.equal(fs.lstatSync(path.join(x.wt,d)).isSymbolicLink(),false,d);
  assert.equal(git(x.wt,'status','--porcelain'),'');
});

const agy={program:fakeAgy,config:'provider: agy\nmodel: gemini-test-medium\n'};

test('agy gets the prompt as a file, closed input and unknown context; reviewer edits are undone',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'}},{write:{'a.txt':'reviewer\n','extra.txt':'x\n'},answer:'Looks right.\nVERDICT: PASS'}],agy);
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'landed');
  assert.equal(git(x.wt,'show','HEAD:a.txt'),'a');
  assert.equal(git(x.wt,'ls-tree','--name-only','HEAD','extra.txt'),'');
  assert.equal(git(x.wt,'status','--porcelain'),'');
  assert.match(x.prompt(0),/# Your task[\s\S]*Create a\.txt/);
  const args=JSON.parse(fs.readFileSync(path.join(x.play,'args-0.json'),'utf8'));
  assert.deepEqual([args[0],args[1],...args.slice(3)],['--no-server','-p','--model','gemini-test-medium','--dangerously-skip-permissions','--print-timeout','1560s']); // stepMinutes 25, plus one
  assert.match(args[2],/^Read the file ".*logs.*" completely/);
  assert.equal(fs.readFileSync(path.join(x.play,'stdin-0.txt'),'utf8'),'');
  assert.equal(s.steps['01-a'].peak,null);
  assert.match(x.report(),/Largest context: unknown \(agy reports no token counts\)/);
});

test('agy needs its own model and refuses xhigh ones',async t=>{
  for(const [config,message] of [['provider: agy\n',/needs a model/],['provider: agy\nmodel: gemini-test-xhigh\n',/xhigh/],['provider: other\n',/claude or agy/],['provider: agy\nmodel: sonnet\n',/Claude Code name/]])
    await assert.rejects(setup(t,[],{program:fakeAgy,config}).run(),message);
  await assert.rejects(setup(t,[],{...agy,briefs:{'01-a':'Commit: x\nModel: gemini-test-xhigh\n\nDo it.\n'}}).run(),/xhigh/);
  await assert.rejects(setup(t,[],{...agy,briefs:{'01-a':'Commit: x\nModel: opus\n\nDo it.\n'}}).run(),/Claude Code name/);
});
