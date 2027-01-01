import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {setup,bin} from '../test-support/chain-setup.mjs';

test('check accepts --repo for a folder outside the repository with push set',t=>{
  const x=setup(t,[],{config:'push: origin\n'});
  const withRepo=spawnSync(process.execPath,[bin,'check',x.folder,'--repo',x.repo],{encoding:'utf8'});
  assert.equal(withRepo.status,0,withRepo.stdout+withRepo.stderr);
  assert.match(withRepo.stdout,/^ok\s+01-a\s+feat: add a$/m);
  assert.doesNotMatch(withRepo.stdout,/^BAD\s/m);
  const withoutRepo=spawnSync(process.execPath,[bin,'check',x.folder],{encoding:'utf8'});
  assert.equal(withoutRepo.status,1,withoutRepo.stdout+withoutRepo.stderr);
  assert.match(withoutRepo.stdout,/^BAD\s/m);
});
