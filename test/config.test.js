import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateWorkflow, loadWorkflow, scopesOverlap, pathInScope } from '../src/config.js';
const base = steps => ({version:1,name:'example',steps});
test('validates a dependency DAG and defaults',()=>{
  const c=validateWorkflow(base([{id:'first',type:'mock'},{id:'second',type:'approval',dependsOn:['first']}]));
  assert.equal(c.steps[0].maxAttempts,1); assert.equal(c.maxParallel,1); assert.equal(c.steps[1].writes,false);
});
test('rejects malformed or unsafe graphs',()=>{
  for(const steps of [
    [{id:'a',type:'mock',dependsOn:['missing']}],
    [{id:'a',type:'mock',dependsOn:['b']},{id:'b',type:'mock',dependsOn:['a']}],
    [{id:'a',type:'mock'},{id:'a',type:'mock'}],
    [{id:'a',type:'shell',command:'echo',args:'bad'}],
    [{id:'a',type:'shell',command:'echo',scope:['../secret']}],
    [{id:'a',type:'agent',provider:'opencode',prompt:'hello'}],
    [{id:'a',type:'mock',maxAttempts:0}],
    [{id:'a',type:'mock',unknown:'oops'}]
  ]) assert.throws(()=>validateWorkflow(base(steps)),/Invalid workflow/);
});
test('scope overlap is conservative for prefix paths',()=>{
  assert(scopesOverlap(['src/**'],['src/app.js']));
  assert(scopesOverlap(['**'],['src']));
  assert(!scopesOverlap(['src'],['test']));
  assert(pathInScope('src/a.js',['src/**'])); assert(!pathInScope('src2/a.js',['src']));
});
test('YAML children load and escape/cycle are rejected',()=>{
  const d=mkdtempSync(join(tmpdir(),'chain-conf-'));
  try {
    writeFileSync(join(d,'parent.yaml'),'version: 1\nname: parent\nsteps:\n  - id: child\n    type: chain\n    workflow: child.yaml\n');
    writeFileSync(join(d,'child.yaml'),'version: 1\nname: child\nsteps:\n  - id: demo\n    type: mock\n');
    assert.equal(loadWorkflow(join(d,'parent.yaml')).steps[0].child.steps[0].id,'demo');
    writeFileSync(join(d,'child.yaml'),'version: 1\nname: child\nsteps:\n  - id: demo\n    type: chain\n    workflow: parent.yaml\n');
    assert.throws(()=>loadWorkflow(join(d,'parent.yaml')),/cycle/);
  } finally {rmSync(d,{recursive:true,force:true})}
});
