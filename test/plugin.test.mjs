import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {skillInstall} from '../tools/install-skill.mjs';

test('plugin manifests and portable skill are consistent',()=>{
  const version=JSON.parse(readFileSync('package.json')).version;
  const claude=JSON.parse(readFileSync('.claude-plugin/plugin.json'));
  const codex=JSON.parse(readFileSync('plugins/handoff-chains/.codex-plugin/plugin.json'));
  const market=JSON.parse(readFileSync('.agents/plugins/marketplace.json'));
  assert.equal(claude.version,version);assert.equal(codex.version,version);
  assert.equal(claude.name,codex.name);assert.equal(market.plugins[0].name,codex.name);
  const source=readFileSync('skills/handoff-chains/SKILL.md');
  assert.match(source.toString(),/^---\nname: handoff-chains\ndescription: /);
  assert.ok(source.equals(readFileSync(resolve(market.plugins[0].source.path,codex.skills,'handoff-chains/SKILL.md'))));
});
test('installer idempotently installs all supported project skill paths and removes own copy only',()=>{
  const root=mkdtempSync(join(tmpdir(),'hc-skills-'));
  try{
    for(const [host,base] of [['claude','.claude'],['codex','.agents'],['opencode','.opencode']]){
      assert.equal(skillInstall(root,host,'status'),'not-installed');
      assert.equal(skillInstall(root,host),'installed');
      assert.equal(skillInstall(root,host),'already-installed');
      const file=join(root,base,'skills','handoff-chains','SKILL.md');
      writeFileSync(join(root,base,'skills','handoff-chains','foreign.txt'),'preserve');
      assert.equal(skillInstall(root,host,'status'),'installed');
      assert.equal(skillInstall(root,host,'uninstall'),'uninstalled');
      assert.equal(readFileSync(join(root,base,'skills','handoff-chains','foreign.txt'),'utf8'),'preserve');
      writeFileSync(file,'foreign skill');
      assert.throws(()=>skillInstall(root,host),/refusing overwrite/i);
      assert.throws(()=>skillInstall(root,host,'uninstall'),/refusing overwrite/i);
    }
  }finally{rmSync(root,{recursive:true,force:true})}
});
test('installer rejects symlinked host dirs',()=>{
  if(process.platform==='win32')return;
  const root=mkdtempSync(join(tmpdir(),'hc-skills-'));
  try{mkdirSync(join(root,'outside'));symlinkSync(join(root,'outside'),join(root,'.claude'));assert.throws(()=>skillInstall(root,'claude'),/linked path/);}
  finally{rmSync(root,{recursive:true,force:true})}
});
