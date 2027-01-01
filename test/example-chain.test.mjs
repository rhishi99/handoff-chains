import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {loadConfig,readBriefs} from '../src/chain/briefs.js';

const folder=fileURLToPath(new URL('../examples/chain',import.meta.url));

test('example chain loads with no errors and matches documented route defaults',()=>{
  const config=loadConfig(folder);
  const {briefs,errors}=readBriefs(folder,config);
  assert.equal(config.push,false);
  assert.deepEqual(errors,[]);
  assert.deepEqual(
    briefs.map(b=>({route:b.route,model:b.model,effort:b.effort,review:b.review,requireTests:b.requireTests})),
    [
      {route:'code',model:'sonnet',effort:'medium',review:true,requireTests:true},
      {route:'ui',model:'sonnet',effort:'high',review:true,requireTests:true},
      {route:'light',model:'haiku',effort:'low',review:false,requireTests:false},
    ],
  );
  assert.ok(briefs[0].tests.Tests.length>0);
  assert.ok(briefs[1].tests.Tests.length>0);
  assert.deepEqual(briefs[2].tests.Tests,[]);
});
