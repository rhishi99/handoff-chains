import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {resolveInvocation} from '../src/platform.js';

const windows={skip:process.platform!=='win32'&&'Windows npm shims'};
function folder(t,...files){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chain-platform-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for(const f of files){fs.mkdirSync(path.dirname(path.join(dir,f)),{recursive:true});fs.writeFileSync(path.join(dir,f),'')}
  return dir;
}
const script=path.join('node_modules','@openai','codex','bin','codex.js');

test('elsewhere than Windows, codex is started as it is',{skip:process.platform==='win32'&&'not Windows'},t=>{
  const dir=folder(t,'codex.cmd',script);
  assert.deepEqual(resolveInvocation('codex',['exec'],{env:{PATH:dir}}),{command:'codex',args:['exec']});
});

test('the codex npm shim becomes Node and its script',windows,t=>{
  const dir=folder(t,'codex.cmd',script),want={command:process.execPath,args:[path.join(dir,script),'exec']};
  assert.deepEqual(resolveInvocation('codex',['exec'],{env:{PATH:dir}}),want);
  assert.deepEqual(resolveInvocation(path.join(dir,'codex.cmd'),['exec'],{env:{PATH:''}}),want);
});

test('codex is never taken from the current folder or a relative PATH entry',windows,t=>{
  const dir=folder(t,'codex.cmd',script),before=process.cwd();
  process.chdir(dir); // restored before the folder is removed
  try{assert.throws(()=>resolveInvocation('codex',[],{cwd:dir,env:{PATH:'.'}}),/not found/)}finally{process.chdir(before)}
});

test('a codex shim without its script is refused',windows,t=>{
  assert.throws(()=>resolveInvocation('codex',[],{env:{PATH:folder(t,'codex.cmd')}}),/Cannot resolve codex/);
});

test('the copilot npm shim becomes Node and the loader beside it',windows,t=>{
  const loader=path.join('node_modules','@github','copilot','npm-loader.js'),dir=folder(t,'copilot.cmd',loader);
  assert.deepEqual(resolveInvocation('copilot',['--model','auto'],{env:{PATH:dir}}),{command:process.execPath,args:[path.join(dir,loader),'--model','auto']});
  assert.throws(()=>resolveInvocation('copilot',[],{env:{PATH:folder(t,'copilot.cmd')}}),/Cannot resolve copilot/);
});

test('the gemini npm shim becomes Node and its bundle',windows,t=>{
  const bundle=path.join('node_modules','@google','gemini-cli','bundle','gemini.js'),dir=folder(t,'gemini.cmd',bundle);
  assert.deepEqual(resolveInvocation('gemini',['--yolo'],{env:{PATH:dir}}),{command:process.execPath,args:[path.join(dir,bundle),'--yolo']});
  assert.throws(()=>resolveInvocation('gemini',[],{env:{PATH:folder(t,'gemini.cmd')}}),/Cannot resolve gemini/);
});
