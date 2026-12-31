import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {importBriefs, importQueue} from '../tools/import-handoff.mjs';
const options = {model:'opencode/example-free',maxAttempts:2,timeoutMs:120000,gateExecutable:'node',gateArgs:['--test']};
function fixture(fn) { const dir=mkdtempSync(join(tmpdir(),'chain-import-')); try {return fn(dir);} finally {rmSync(dir,{recursive:true,force:true});} }
test('brief import in numbered order, excludes shared rules and replaces legacy model metadata',()=>fixture(dir=>{
  writeFileSync(join(dir,'10-final.md'),'Commit: docs: final\n\nVerify docs');
  writeFileSync(join(dir,'02-plan.md'),'Model: legacy-paid\nCommit: docs: plan\n\nWrite plan');
  writeFileSync(join(dir,'_rules.md'),'Not an executable brief');
  const chain=importBriefs(dir,options);
  assert.deepEqual(chain.steps.map(x=>x.id),['brief-02-plan','brief-10-final']);
  assert.deepEqual(chain.steps[1].dependsOn,['brief-02-plan']);
  assert.equal(chain.steps[0].model,'opencode/example-free');
  assert.doesNotMatch(chain.steps[0].prompt,/legacy-paid|Not an executable brief/);
  assert.deepEqual(chain.steps[0].gates,[{command:'node',args:['--test']}]);
}));
test('queue preserves dependency graph, acceptance and scopes; skip disabled unrelated work',()=>fixture(dir=>{
  const path=join(dir,'queue.json');writeFileSync(path,JSON.stringify({schemaVersion:1,tasks:[
    {id:'plan',title:'Plan',enabled:true,scope:['docs/**'],acceptance:['Plan readable']},
    {id:'back',title:'Backend',dependsOn:['plan'],scope:['src/**'],touches:['src/api.js']},
    {id:'later',title:'Later',enabled:false}
  ]}));
  const chain=importQueue(path,options);
  assert.deepEqual(chain.steps.map(x=>x.id),['plan','back']);
  assert.deepEqual(chain.steps[1].scope,['src/**']);assert.deepEqual(chain.steps[1].dependsOn,['plan']);
  assert.match(chain.steps[0].prompt,/Plan readable/);
}));
test('queue refuses disabled prerequisite, missing prerequisite, cycles, unsafe scopes and duplicate IDs',()=>fixture(dir=>{
  const p=join(dir,'queue.json');
  for (const [tasks,pattern] of [
    [[{id:'a',dependsOn:['b']},{id:'b',enabled:false}],/disabled/],
    [[{id:'a',dependsOn:['b']}],/missing/],
    [[{id:'a',dependsOn:['b']},{id:'b',dependsOn:['a']}],/cycle/],
    [[{id:'a',scope:['../outside']}],/Unsafe/],
    [[{id:'a'},{id:'a'}],/Duplicate/]
  ]) {writeFileSync(p,JSON.stringify({schemaVersion:1,tasks}));assert.throws(()=>importQueue(p,options),pattern);}
}));
test('brief importer refuses symlinks when the OS permits creating them',t=>fixture(dir=>{
  writeFileSync(join(dir,'source.md'),'source');
  try { symlinkSync(join(dir,'source.md'),join(dir,'01-link.md')); }
  catch (error) {
    if (process.platform==='win32' && ['EPERM','EACCES'].includes(error.code)) {
      t.skip('Windows file symlink creation unavailable without Developer Mode or elevation');
      return;
    }
    throw error;
  }
  assert.throws(()=>importBriefs(dir,options),/regular brief/);
}));
test('brief importer refuses missing explicit model independently of symlink privileges',()=>fixture(dir=>{
  writeFileSync(join(dir,'01-plan.md'),'Plan');
  assert.throws(()=>importBriefs(dir,{...options,model:''}),/model/);
}));
test('explicit handoff context is bounded, credential lines redacted and attached to initial step only',()=>fixture(dir=>{
  const checkpoint=join(dir,'CURRENT.md');
  writeFileSync(checkpoint,['Goal: finish tests','API_KEY=sk-supersecretvalue123456','AWS_SECRET_ACCESS_KEY=secret-example','-----BEGIN PRIVATE KEY-----','someprivatekeybody','-----END PRIVATE KEY-----','</handoff-context>',...Array.from({length:30},(_,i)=>'note '+i)].join('\n'));
  writeFileSync(join(dir,'00-plan.md'),'Plan a release');
  writeFileSync(join(dir,'01-fix.md'),'Fix issue');
  const noNote=importBriefs(dir,options);assert.doesNotMatch(noNote.steps[0].prompt,/Goal: finish/);
  const chain=importBriefs(dir,{...options,handoffNote:checkpoint});
  assert.match(chain.steps[0].prompt,/Goal: finish tests/);
  assert.match(chain.steps[0].prompt,/redacted potential credential line/);
  assert.match(chain.steps[0].prompt,/truncated/);
  assert.doesNotMatch(chain.steps[0].prompt,/supersecretvalue|secret-example|someprivatekeybody|note 29/);
  assert.doesNotMatch(chain.steps[1].prompt,/Goal: finish tests/);
}));
