import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {setup,brief,fakeAgy} from '../test-support/chain-setup.mjs';
import {ClaudeStream} from '../src/chain/agent.js';

const two={briefs:{'01-a':brief(),'02-b':brief('b')},config:'review: false\nspendCap: 1\n'};
const limitOf=(x,n)=>{const a=JSON.parse(fs.readFileSync(path.join(x.play,'args-'+n+'.json'),'utf8')),i=a.indexOf('--max-budget-usd');return i<0?undefined:Number(a[i+1])};
const raise=(x,to)=>{const f=path.join(x.folder,'chain.yaml');fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace(/spendCap: .*/,'spendCap: '+to))};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' is not '+b);

test('the chain pauses at the cap, keeps the next brief, and continues after the cap is raised',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'},cost:1.2},{write:{'b.txt':'b\n'},cost:.3}],two);
  const s=await x.run();
  assert.equal(s.status,'spend-cap');assert.match(s.message,/\$1 was reached/);assert.equal(x.calls(),1);
  assert.equal(s.steps['01-a'].status,'landed');assert.equal(s.steps['02-b'].passes,0);
  assert.match(x.report(),/\$1\.20 of \$1\.00/);
  assert.equal((await x.run()).status,'spend-cap');assert.equal(x.calls(),1); // spending is remembered
  raise(x,2);
  const again=await x.run();
  assert.equal(again.status,'complete');assert.equal(again.steps['02-b'].status,'landed');
  near(again.spent,1.5);near(limitOf(x,1),.8);
});

test('each session gets only what is left; one that reaches it pauses and its work is kept',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'},cost:.4},{write:{'b.txt':'half\n'},budget:true,cost:.61},{write:{'b.txt':'b\n'},cost:.1}],two);
  const s=await x.run();
  near(limitOf(x,0),1);near(limitOf(x,1),.6);
  assert.equal(s.status,'spend-cap');assert.equal(s.limits.length,0);
  assert.equal(fs.readFileSync(path.join(x.wt,'b.txt'),'utf8'),'half\n');
  raise(x,5);
  assert.equal((await x.run()).steps['02-b'].status,'landed');assert.match(x.prompt(2),/was interrupted/);
});

test('without a cap no limit is passed, and the cost is still reported',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'},cost:.25}],{config:'review: false\n'}),s=await x.run();
  assert.equal(s.status,'complete');assert.equal(limitOf(x,0),undefined);assert.match(x.report(),/list prices: \$0\.25\./);
});

test('a session that reported no cost is estimated, also when the runner itself stopped',async t=>{
  const x=setup(t,[{write:{'a.txt':'a\n'},cost:.1}],{config:'review: false\nspendCap: 5\n'}),s=await x.run();
  const file=path.join(x.folder,'logs/state.json'),log=path.join(x.folder,'logs/lost.jsonl');
  const line={type:'assistant',message:{id:'m',model:'claude-sonnet-x',usage:{input_tokens:1000,cache_creation_input_tokens:10000,cache_read_input_tokens:100000,output_tokens:1},content:[{type:'text',text:'x'.repeat(3000)}]}};
  fs.writeFileSync(log,JSON.stringify(line)+'\n'+JSON.stringify({...line,parent_tool_use_id:'t',message:{...line.message,id:'h',model:'claude-haiku-x'}})+'\n');
  const want=(31000*3+1000*15+31000*1+1000*5)/1e6,stream=new ClaudeStream(log,Infinity);stream.finish();
  near(stream.cost().cost,want);assert.equal(stream.cost().estimated,true);
  fs.writeFileSync(file,JSON.stringify({...s,openLog:{file:log,step:'01-a'}}));
  const after=await x.run();
  near(after.spent-s.spent,want);assert.equal(after.openLog,null);assert.equal(after.spentEstimated,true);
});

test('a cap must be an amount, and agy cannot have one',async t=>{
  for(const bad of ['0','-5','"10"','true','.nan'])await assert.rejects(setup(t,[],{config:'spendCap: '+bad+'\n'}).run(),/spendCap must be/);
  await assert.rejects(setup(t,[],{program:fakeAgy,config:'provider: agy\nmodel: gemini-test-medium\nspendCap: 5\n'}).run(),/agy does not report/);
});
