import test from 'node:test';
import assert from 'node:assert/strict';
import {zeroPriceTextModels,parseSignedOutModels,intersectFreeModels,selectFreeModel,doctor} from '../src/model-discovery.js';
const model=(id,input,output,cache)=>({id,owned_by:'opencode',cost:{text:{input:{price:input,...(cache?{cache}:{})},output:{price:output}}}});
test('free selection requires explicit zero input/output/cache price and anonymous visible model',()=>{
  const catalog={data:[model('free-real',0,0,{read:0,write:0}),model('label-free-but-paid',0,1),model('paid-cache-free',0,0,{read:1}),model('not-visible',0,0),{id:'unknown-free',owned_by:'opencode'},model('another',0,0)]};
  const listed='opencode/free-real\nopencode/label-free-but-paid\nopencode/paid-cache-free\nopencode/unknown-free\nopencode/another\nanthropic/other\n';
  assert.deepEqual(intersectFreeModels(catalog,listed),['opencode/another','opencode/free-real']);
  assert.equal(selectFreeModel(intersectFreeModels(catalog,listed),'opencode/free-real'),'opencode/free-real');
  assert.throws(()=>selectFreeModel(intersectFreeModels(catalog,listed),'opencode/label-free-but-paid'),/not verified/);
  assert.throws(()=>selectFreeModel([]),/no model/i);
});
test('catalog fails closed for unknown pricing, tiers and missing provider',()=>{
  assert.throws(()=>zeroPriceTextModels({}),/Unrecognized/);
  const t=model('tier',0,0);t.cost.text.input.tiers=[{price:2}];
  const foreign=model('foreign',0,0);foreign.owned_by='other';
  assert.deepEqual(zeroPriceTextModels({data:[t,foreign,model('string','0',0)]}),[]);
  assert.deepEqual(parseSignedOutModels('\x1b[32mopencode/ok\x1b[0m\nopenrouter/other\nnot a model\nopencode/ok'),['opencode/ok']);
});
test('offline doctor does not contact provider catalog',async()=>{
  const d=await doctor();assert.equal(d.node,process.version);assert.equal(d.freeDiscovery,null);
  assert.equal(typeof d.git.available,'boolean');assert.equal(typeof d.opencode.available,'boolean');
});
test('CLI doctor is machine readable and models refuses unspecified pricing mode',async()=>{
  const {spawnSync}=await import('node:child_process');
  const x=spawnSync(process.execPath,['bin/handoff-chains.js','doctor','--json'],{encoding:'utf8',timeout:15000});
  assert.equal(x.status,0);assert.equal(JSON.parse(x.stdout).freeDiscovery,null);
  const y=spawnSync(process.execPath,['bin/handoff-chains.js','models'],{encoding:'utf8',timeout:15000});
  assert.equal(y.status,1);assert.match(y.stderr,/models --free/);
});
