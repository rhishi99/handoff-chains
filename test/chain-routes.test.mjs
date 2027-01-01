import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {setup,git,brief,PASS,FIX,fakeAgy} from '../test-support/chain-setup.mjs';
import {loadConfig,readBriefs} from '../src/chain/briefs.js';

const args=(x,n)=>JSON.parse(fs.readFileSync(path.join(x.play,'args-'+n+'.json'),'utf8'));
const opt=(a,name)=>a[a.indexOf(name)+1];
const head=(n,lines)=>brief(n).replace('\n','\n'+lines+'\n');
const counter="require('fs').appendFileSync(process.argv[1],'x')";
const counted=(x,text)=>fs.writeFileSync(path.join(x.folder,'chain.yaml'),fs.readFileSync(path.join(x.folder,'chain.yaml'),'utf8')
  .replace('checks: [[node, check.cjs]]','checks: [[node, -e, '+JSON.stringify(counter)+', '+JSON.stringify(path.join(x.root,'runs'))+'], [node, check.cjs]]')+(text??''));
const runs=x=>fs.readFileSync(path.join(x.root,'runs'),'utf8').length;

test('routes pick the model and effort; Model wins; the review has its own route',async t=>{
  const w=n=>({write:{[n+'.txt']:n+'\n'}});
  const x=setup(t,[w('a'),w('b'),PASS,w('c'),w('d')],{config:'review: false\nroutes:\n  review: {model: opus}\n  docs: {model: haiku}\n',
    briefs:{'01-a':brief(),'02-b':head('b','Route: ui\nReview: yes'),'03-c':head('c','Route: light'),'04-d':head('d','Route: docs\nModel: fable')}});
  const s=await x.run();
  assert.equal(s.status,'complete');assert.equal(x.calls(),5);
  assert.deepEqual([0,1,2,3,4].map(n=>[opt(args(x,n),'--model'),opt(args(x,n),'--effort')]),
    [['sonnet','medium'],['sonnet','high'],['opus','medium'],['haiku','low'],['fable','medium']]);
});

test('sessions start light with a haiku helper; the reviewer gets neither edit tools nor the helper',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'}},PASS]);await x.run();
  const work=args(x,0),review=args(x,1);
  assert.equal(opt(work,'--setting-sources'),'project,local');assert.equal(opt(work,'--tools'),'Bash,Read,Grep,Glob,Edit,Write,Agent');
  assert.equal(JSON.parse(opt(work,'--agents')).helper.model,'haiku');assert.match(x.prompt(0),/`helper` agent/);
  assert.equal(opt(review,'--tools'),'Bash,Read,Grep,Glob');assert.ok(!review.includes('--agents'));assert.ok(review.includes('--disallowedTools'));
});

test('startup: full and helper: false leave the normal Claude Code setup alone',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'}}],{config:'review: false\nstartup: full\nhelper: false\n'});await x.run();
  for(const flag of ['--setting-sources','--tools','--agents'])assert.ok(!args(x,0).includes(flag),flag);
  assert.doesNotMatch(x.prompt(0),/`helper` agent/);
});

test('checks run once per brief, also when a review asked for a repair',async t=>{
  const x=setup(t,[{write:{'a.txt':'one\n'}},FIX,{write:{'a.txt':'two\n'}}]);counted(x);
  const s=await x.run();
  assert.equal(s.steps['01-a'].note,'review fixes applied, not reviewed again');assert.equal(runs(x),1);
});

test('a failed check is repaired, and the note says the repair was not reviewed',async t=>{
  const x=setup(t,[{write:{'a.txt':'BROKEN\n'}},PASS,{write:{'a.txt':'good\n'}}]);
  const s=await x.run();
  assert.match(x.prompt(2),/found broken text/);assert.equal(s.steps['01-a'].note,'repaired after the review, not reviewed again');
  assert.equal(git(x.wt,'show','HEAD:a.txt'),'good');
});

test('a first review on the second try still lands work that passes, with its points open',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n','other.txt':'x\n'}},{remove:['other.txt']},FIX]);counted(x);
  const s=await x.run();
  assert.equal(s.steps['01-a'].status,'landed');assert.equal(s.steps['01-a'].note,'review points still OPEN');assert.equal(runs(x),1);
});

test('reviewed work that never passes the checks is parked, not landed',async t=>{
  const broken=[{write:{'a.txt':'BROKEN 1\n'}},FIX,{write:{'a.txt':'BROKEN 2\n'}}];
  const x=setup(t,[...broken,...broken]);const s=await x.run();
  assert.equal(s.steps['01-a'].status,'parked');assert.match(s.steps['01-a'].note,/check-1 failed/);
  assert.equal(git(x.wt,'show',s.steps['01-a'].branch+':a.txt'),'BROKEN 2');
});

test('bad routes, helpers and headers are refused before anything runs',async t=>{
  for(const [config,message] of [['routes: {ui: {speed: fast}}\n',/unknown setting routes\.ui\.speed/],['routes: {ui: {model: --x}}\n',/must be text/],['startup: tiny\n',/light or full/],['helper: true\n',/helper must be/]])
    await assert.rejects(setup(t,[],{config}).run(),message);
  for(const [lines,message] of [['Route: nope',/unknown Route nope; use one of code, ui, light/],['Route: review',/unknown Route review/],['Review: maybe',/yes or no/]])
    await assert.rejects(setup(t,[],{briefs:{'01-a':head('a',lines)}}).run(),message);
  await assert.rejects(setup(t,[],{program:fakeAgy,config:'provider: agy\nmodel: gemini-test\nroutes: {ui: {model: opus}}\n'}).run(),/allowed agy model/);
});

test('review and a new test are on by default; light skips both, and each can be turned off',async t=>{
  const only=(text,config='')=>{const x=setup(t,[],{config,briefs:{'01-a':text}}),f=path.join(x.folder,'chain.yaml');
    fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace('requireTests: false\n',''));
    const {review,requireTests}=readBriefs(x.folder,loadConfig(x.folder)).briefs[0];return [review,requireTests]};
  assert.deepEqual(only(head('a','Route: code')),[true,true]);
  assert.deepEqual(only(head('a','Route: light')),[false,false]);
  assert.deepEqual(only(head('a','Route: light\nReview: yes')),[true,false]);
  assert.deepEqual(only(head('a','Review: no')),[false,true]);
  assert.deepEqual(only(brief(),'review: false\n'),[false,true]);
});

test('work without a test is sent back once, and a light brief lands without one',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'}},{write:{'test/a.txt':'t\n'}},PASS,{write:{'b.txt':'b\n'}}],{config:'requireTests: true\n',
    briefs:{'01-a':brief(),'02-b':head('b','Route: light')}}),s=await x.run();
  assert.match(x.prompt(1),/No test was added or changed/);assert.equal(s.steps['01-a'].status,'landed');
  assert.equal(s.steps['02-b'].status,'landed');assert.equal(x.calls(),4);
});
