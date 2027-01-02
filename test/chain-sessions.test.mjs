import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {setup,clock,git,brief,PASS,fakeAgy,fakeCodex,fakeCopilot,fakeGemini,fakeOpenCode} from '../test-support/chain-setup.mjs';
import {summary} from '../src/chain/report.js';
import {loadConfig} from '../src/chain/briefs.js';
import {runOpenCode} from '../src/chain/opencode.js';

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

const codex={program:fakeCodex,config:'provider: codex\nmodel: gpt-test\n'};

test('codex gets the prompt on standard input; context is unknown, output known and reviewer edits are undone',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'},output:'x'.repeat(3e6)},{write:{'a.txt':'reviewer\n','extra.txt':'x\n'},answer:'Looks right.\nVERDICT: PASS'}],codex);
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'landed');assert.equal(s.steps['01-a'].note,'');
  assert.equal(git(x.wt,'show','HEAD:a.txt'),'a');
  assert.equal(git(x.wt,'ls-tree','--name-only','HEAD','extra.txt'),'');
  assert.equal(git(x.wt,'status','--porcelain'),'');
  assert.match(x.prompt(0),/# Your task[\s\S]*Create a\.txt/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(x.play,'args-0.json'),'utf8')),
    ['exec','--json','--ephemeral','--skip-git-repo-check','--dangerously-bypass-approvals-and-sandbox','-m','gpt-test','-c','model_reasoning_effort=medium','-']);
  assert.equal(s.steps['01-a'].peak,null);assert.equal(s.steps['01-a'].output,382);
  assert.equal(summary(s).largestContext,null);assert.equal(summary(s).outputTokens,382);assert.equal(summary(s).costUsd,null);
  assert.match(x.report(),/Largest context: unknown \(codex reports no context size\)/);
  assert.match(x.report(),/\| 01-a \| landed \| \w+ \| 2 \| unknown \|/);
  assert.doesNotMatch(x.report(),/0k|list prices/);
});

test('a failed codex session is a usage limit only by its error, not by answers or command output',async t=>{
  const c=clock(t),x=setup(t,[{fail:"You've hit your usage limit."},{write:{'a.txt':'a\n'}},PASS],codex);
  const s=await x.run({sleep:c.sleep,poll:600000});
  assert.equal(s.status,'complete');assert.equal(s.limits.length,1);assert.equal(s.steps['01-a'].output,null);
  const y=setup(t,Array(3).fill({fail:'stream broke',output:'429 rate limit quota'}),codex);
  const failed=await y.run({sleep:c.sleep,poll:600000}).catch(e=>e);
  assert.equal(failed.status,'agent-failed');assert.match(failed.message,/stream broke/);
});

test('codex needs its own model, may use xhigh, and has no helper or spending cap',async t=>{
  for(const [config,message] of [['provider: codex\n',/codex needs a model/],['provider: codex\nmodel: opus\n',/Claude Code name/],['provider: other\n',/codex, claude or agy/],
    ['provider: codex\nmodel: gpt-test\nhelper: x\n',/helper .*codex/],['provider: codex\nmodel: gpt-test\nspendCap: 5\n',/codex does not report/]])
    await assert.rejects(setup(t,[],{program:fakeCodex,config}).run(),message);
  await assert.rejects(setup(t,[],{...codex,briefs:{'01-a':'Commit: x\nModel: sonnet\n\nDo it.\n'}}).run(),/not a codex one/);
  const config=loadConfig(setup(t,[],{program:fakeCodex,config:'provider: codex\nmodel: gpt-xhigh\neffort: xhigh\n'}).folder);
  assert.equal(config.routes.code.model,'gpt-xhigh');assert.equal(config.routes.light.effort,'xhigh');assert.equal(config.helper,false);
});

const opencode={program:fakeOpenCode,config:'provider: opencode\nmodel: test/model-1\n'};
const args=(x,n)=>JSON.parse(fs.readFileSync(path.join(x.play,'args-'+n+'.json'),'utf8'));
const run=['run','--print-logs','--log-level','ERROR','--pure','--auto','--model','test/model-1','--format','json'];

test('opencode gets the prompt on standard input and reports context and output; effort is passed only when set',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'}},PASS],opencode);
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'landed');assert.match(x.prompt(0),/# Your task[\s\S]*Create a\.txt/);
  assert.deepEqual(args(x,0),run);assert.deepEqual(args(x,1),run);
  assert.equal(s.steps['01-a'].peak,3005);assert.equal(s.steps['01-a'].output,440);
  assert.equal(summary(s).costUsd,null);assert.match(x.report(),/Largest context: 3k tokens \(new session at 130k\)/);
  const y=setup(t,[{write:{'a.txt':'a\n'}},PASS],{...opencode,config:opencode.config+'routes: {review: {effort: high}}\n'});
  await y.run();
  assert.deepEqual(args(y,0),run);assert.deepEqual(args(y,1),[...run,'--variant','high']);
  const z=setup(t,[{write:{'a.txt':'a\n'}},PASS],{...opencode,config:opencode.config+'effort: medium\n'});
  await z.run();
  assert.deepEqual(args(z,0),[...run,'--variant','medium']);
});

test('a full opencode session is ended after a tool step and a fresh one continues',async t=>{
  const x=setup(t,[{write:{'a.txt':'half\n'},context:131000,hang:true},{write:{'a.txt':'whole\n'}},PASS],opencode);
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'landed');assert.equal(s.steps['01-a'].sessions,3);assert.equal(s.steps['01-a'].peak,132005);
  assert.match(x.prompt(1),/# Continue/);assert.equal(git(x.wt,'show','HEAD:a.txt'),'whole');
});

test('an opencode error event fails a session that exits 0, and is a usage limit only by that error',async t=>{
  const c=clock(t),x=setup(t,[{fail:'Rate limit exceeded'},{write:{'a.txt':'a\n'}},PASS],opencode);
  const s=await x.run({sleep:c.sleep,poll:600000});
  assert.equal(s.status,'complete');assert.equal(s.limits.length,1);
  const y=setup(t,Array(3).fill({fail:'stream broke',output:'429 rate limit quota'}),opencode);
  const failed=await y.run({sleep:c.sleep,poll:600000}).catch(e=>e);
  assert.equal(failed.status,'agent-failed');assert.match(failed.message,/stream broke/);
});

test('opencode waiting silently at a usage limit counts as a limit; a limit it got past, or another error, does not',async t=>{
  const limit='AI_APICallError: Free usage limit reached',dir=fs.mkdtempSync(path.join(os.tmpdir(),'hc-oc-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const run=async(name,turn,more)=>{
    const d=path.join(dir,name);fs.mkdirSync(d);fs.writeFileSync(path.join(d,'script.json'),JSON.stringify([turn]));
    return runOpenCode({argv:[process.execPath,fakeOpenCode,d],model:'test/m',prompt:'x',cwd:d,log:path.join(d,'log.jsonl'),env:process.env,
      timeoutMs:60000,handoffAt:130000,shouldStop:()=>false,...more});
  };
  const [early,late,other,past,full]=await Promise.all([run('early',{log:limit,hang:true},{stallMs:300}),run('late',{log:limit,hang:true},{timeoutMs:5000}),
    run('other',{log:'socket closed',hang:true},{stallMs:300,timeoutMs:5000}),run('past',{log:limit}),run('full',{log:limit,hang:true,context:131000})]);
  assert.equal(early.kind,'limit');assert.equal(early.message,limit);
  assert.deepEqual([late,other,past,full].map(r=>r.kind),['limit','timeout','done','handoff']);
});

test('opencode needs a provider/model name and has no helper or spending cap',async t=>{
  const base={program:fakeOpenCode};
  for(const [config,message] of [['',/opencode needs a model/],['model: opus\n',/Claude Code name/],['model: gpt-test\n',/provider\/model/],
    ['model: test/m\nroutes: {ui: {model: bare}}\n',/routes\.ui\.model must look like/],['model: test/m\nhelper: x\n',/helper .*opencode/],['model: test/m\nspendCap: 5\n',/opencode does not report/]])
    await assert.rejects(setup(t,[],{...base,config:'provider: opencode\n'+config}).run(),message);
  await assert.rejects(setup(t,[],{...opencode,briefs:{'01-a':'Commit: x\nModel: bare\n\nDo it.\n'}}).run(),/provider\/model/);
});

const copilot={program:fakeCopilot,config:'provider: copilot\n'};
const flags=['--allow-all-tools','--no-ask-user','--no-auto-update','--no-color','--disable-builtin-mcps','--model','auto','--output-format','json'];

test('copilot gets the prompt on standard input, never its GitHub tools, and a reviewer may not write',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'}},{write:{'a.txt':'reviewer\n'},answer:'Looks right.\nVERDICT: PASS'}],copilot);
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'landed');assert.equal(git(x.wt,'show','HEAD:a.txt'),'a');
  assert.match(x.prompt(0),/# Your task[\s\S]*Create a\.txt/);
  assert.deepEqual(args(x,0),flags);assert.deepEqual(args(x,1),[...flags,'--deny-tool','write']);
  assert.equal(s.steps['01-a'].peak,null);assert.equal(s.steps['01-a'].output,null);
  assert.equal(summary(s).outputTokens,null);assert.equal(summary(s).costUsd,null);
  assert.match(x.report(),/Largest context: unknown \(copilot reports no token counts\)/);
  const y=setup(t,[{write:{'a.txt':'a\n'}},PASS],{...copilot,config:copilot.config+'model: gpt-test\neffort: high\n'});
  await y.run();
  const own=[...flags.slice(0,6),'gpt-test',...flags.slice(7),'--reasoning-effort','high'];
  assert.deepEqual(args(y,0),own);assert.deepEqual(args(y,1),[...own,'--deny-tool','write']);
});

test('copilot keeps its own login: no GH_TOKEN unless env lists it, while checks stay blocked',async t=>{
  const before={...process.env};
  Object.assign(process.env,{GH_TOKEN:'real-gh',GITHUB_TOKEN:'real-github'});
  t.after(()=>{for(const k of ['GH_TOKEN','GITHUB_TOKEN'])if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k]});
  const check="require('fs').appendFileSync(process.argv[1],(process.env.GH_TOKEN)+' '+process.env.GITHUB_TOKEN+'\\n')";
  const go=async(options,env='')=>{
    const x=setup(t,[{write:{'a.txt':'a\n'}},PASS],options),seen=name=>path.join(x.root,name);
    const commands=['setup','checks','final'].map(k=>k+': [[node, -e, '+JSON.stringify(check)+', '+JSON.stringify(seen(k))+']]\n').join('');
    const yaml=path.join(x.folder,'chain.yaml');
    fs.writeFileSync(yaml,fs.readFileSync(yaml,'utf8').replace(/^checks:.*\n/m,'')+commands+env);
    assert.equal((await x.run()).status,'complete');
    for(const k of ['setup','checks','final'])assert.equal(fs.readFileSync(seen(k),'utf8').split(' ')[0],'blocked',k);
    return [0,1].map(n=>JSON.parse(fs.readFileSync(path.join(x.play,'env-'+n+'.json'),'utf8')));
  };
  for(const env of await go(copilot)){
    assert.equal(env.GH_TOKEN,undefined);assert.equal(env.GITHUB_TOKEN,undefined);
    assert.match(env.GH_CONFIG_DIR,/no-gh$/);assert.equal(env.HANDOFF_CHAIN,'1');
    assert.ok(Object.values(env).includes('disabled://no-push'));
  }
  for(const env of await go(copilot,'env: [GH_TOKEN, GITHUB_TOKEN]\n')){
    assert.equal(env.GH_TOKEN,'real-gh');assert.equal(env.GITHUB_TOKEN,'real-github');
  }
  for(const env of await go({}))assert.equal(env.GH_TOKEN,'blocked'); // another provider
});

test('a failed copilot session is a usage limit only by its error or stderr',async t=>{
  for(const first of [{fail:'You have no quota left'},{fail:'Premium request allowance used up'},{stderr:'You are out of AI credits'}]){
    const c=clock(t),x=setup(t,[first,{write:{'a.txt':'a\n'}},PASS],copilot);
    const s=await x.run({sleep:c.sleep,poll:600000});
    assert.equal(s.status,'complete');assert.equal(s.limits.length,1,JSON.stringify(first));
  }
  const c=clock(t),y=setup(t,Array(3).fill({fail:'Execution failed: Model "x" is not available.',output:'429 quota premium request'}),copilot);
  const failed=await y.run({sleep:c.sleep,poll:600000}).catch(e=>e);
  assert.equal(failed.status,'agent-failed');assert.match(failed.message,/is not available/);
  const z=setup(t,Array(3).fill({answer:'quota',exitCode:1}),copilot);
  assert.equal((await z.run({sleep:c.sleep,poll:600000}).catch(e=>e)).status,'agent-failed');
});

test('copilot has a default model and no Claude names, helper or spending cap',async t=>{
  const config=loadConfig(setup(t,[],copilot).folder);
  assert.equal(config.routes.code.model,'auto');assert.equal(config.routes.light.model,'auto');assert.equal(config.helper,false);
  for(const [extra,message] of [['model: opus\n',/Claude Code name/],['helper: x\n',/helper .*copilot/],['spendCap: 5\n',/copilot does not report/]])
    await assert.rejects(setup(t,[],{...copilot,config:copilot.config+extra}).run(),message);
  await assert.rejects(setup(t,[],{...copilot,briefs:{'01-a':'Commit: x\nModel: haiku\n\nDo it.\n'}}).run(),/not a copilot one/);
});

const gemini={program:fakeGemini,config:'provider: gemini\nmodel: gemini-test\n'};

test('gemini gets the prompt on standard input; deltas are joined and only output tokens are known',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'}},PASS],gemini);
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'landed');assert.equal(s.steps['01-a'].note,'');
  assert.match(x.prompt(0),/# Your task[\s\S]*Create a\.txt/);
  assert.deepEqual(args(x,0),['--yolo','--skip-trust','--output-format','stream-json','--model','gemini-test']);
  assert.equal(s.steps['01-a'].peak,null);assert.equal(s.steps['01-a'].output,4);
  assert.equal(summary(s).costUsd,null);
  assert.match(x.report(),/Largest context: unknown \(gemini reports no context size\)/);
});

test('a gemini session without a success result, exit 0 or an answer is not done',async t=>{
  for(const bad of [{status:'error'},{exitCode:1},{answer:''}]){
    const c=clock(t),x=setup(t,[{write:{'a.txt':'a\n'}},...Array(3).fill({...PASS,...bad})],gemini);
    await x.run({sleep:c.sleep,poll:600000}).catch(e=>e);
    assert.match(fs.readFileSync(path.join(x.folder,'logs/chain.log'),'utf8'),/01-a review: error/,JSON.stringify(bad));
  }
});

test('a failed gemini session is a usage limit only by its error or stderr',async t=>{
  for(const first of [{fail:'You have exhausted your daily quota on this model.'},{fail:'slow down',type:'RESOURCE_EXHAUSTED'},{fail:'broke',stderr:'429 Too Many Requests'}]){
    const c=clock(t),x=setup(t,[first,{write:{'a.txt':'a\n'}},PASS],gemini);
    const s=await x.run({sleep:c.sleep,poll:600000});
    assert.equal(s.status,'complete');assert.equal(s.limits.length,1,JSON.stringify(first));
  }
  const c=clock(t),y=setup(t,Array(3).fill({fail:'stream broke',output:'429 quota',warning:'RESOURCE_EXHAUSTED, retrying'}),gemini);
  const failed=await y.run({sleep:c.sleep,poll:600000}).catch(e=>e);
  assert.equal(failed.status,'agent-failed');assert.match(failed.message,/stream broke/);
});

test('a signed-out gemini says how to sign in and is never a usage limit',async t=>{
  const c=clock(t),x=setup(t,Array(3).fill({signedOut:'quota'}),gemini);
  const failed=await x.run({sleep:c.sleep,poll:600000}).catch(e=>e);
  assert.equal(failed.status,'agent-failed');
  assert.match(failed.message,/Gemini CLI is not signed in; run gemini once and sign in/);
});

test('gemini sessions get API keys only when env lists them',async t=>{
  const keys=['GEMINI_API_KEY','GOOGLE_API_KEY'],before={...process.env};
  for(const k of keys)process.env[k]='dummy';
  t.after(()=>{for(const k of keys)if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k]});
  for(const [extra,want] of [['',undefined],['env: [GEMINI_API_KEY, GOOGLE_API_KEY]\n','dummy']]){
    const x=setup(t,[{write:{'a.txt':'a\n'}},PASS],{...gemini,config:gemini.config+extra});
    await x.run();
    for(const n of [0,1]){
      const env=JSON.parse(fs.readFileSync(path.join(x.play,'env-'+n+'.json'),'utf8'));
      for(const k of keys)assert.equal(env[k],want,k);
    }
  }
});

test('gemini needs its own model and has no effort, helper or spending cap',async t=>{
  for(const [config,message] of [['provider: gemini\n',/gemini needs a model/],['provider: gemini\nmodel: opus\n',/Claude Code name/],
    ['provider: gemini\nmodel: gemini-test\nhelper: x\n',/helper .*gemini/],['provider: gemini\nmodel: gemini-test\nspendCap: 5\n',/gemini does not report/]])
    await assert.rejects(setup(t,[],{program:fakeGemini,config}).run(),message);
  await assert.rejects(setup(t,[],{...gemini,briefs:{'01-a':'Commit: x\nModel: sonnet\n\nDo it.\n'}}).run(),/not a gemini one/);
});
