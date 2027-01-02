import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {PROVIDERS} from '../src/chain/providers.js';

const design=fileURLToPath(new URL('../docs/design/site-v7/',import.meta.url));
const page=readFileSync(join(design,'page.html'),'utf8');
const section=(id,next)=>page.slice(page.indexOf(`<section id="${id}"`),page.indexOf(`<section id="${next}"`));
const text=html=>html.replace(/<span aria-hidden="true">.*?<\/span>/g,'').replace(/<[^>]*>/g,'').trim();

test('site design: index.html is what build.cjs makes from page.html',()=>{
 const copy=mkdtempSync(join(tmpdir(),'hc-site-'));
 try{
  cpSync(design,copy,{recursive:true});rmSync(join(copy,'index.html'));
  const built=spawnSync(process.execPath,[join(copy,'build.cjs')],{cwd:copy,shell:false,encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  assert.equal(readFileSync(join(copy,'index.html'),'utf8'),readFileSync(join(design,'index.html'),'utf8'));
 }finally{rmSync(copy,{recursive:true,force:true})}
});

test('site design: the comparison table has five tools, eleven rows and no empty cell',()=>{
 const when=section('when','code'),table=when.match(/<table>[\s\S]*?<\/table>/)?.[0];
 assert.ok(table,'table in #when');
 assert.doesNotMatch(table,/\\n/,'no literal backslash-n in the table');
 assert.ok(when.indexOf('How it compares')<when.indexOf(table)&&when.indexOf(table)<when.indexOf('When not to use it'));
 assert.match(table,/<caption[^>]*>[^<]+<\/caption>/);
 const columns=[...table.match(/<thead>[\s\S]*<\/thead>/)[0].matchAll(/<th scope="col">([\s\S]*?)<\/th>/g)].map(m=>text(m[1]));
 assert.deepEqual(columns.slice(1),['Handoff Chains','frankbria/ralph-claude-code','kris-hansen/comanda','Fornace/claude-overnight','hareware-labs/cq']);
 for(const tool of columns.slice(2))assert.ok(table.includes(`href="https://github.com/${tool}"`),tool);
 const rows=[...table.match(/<tbody>[\s\S]*<\/tbody>/)[0].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(m=>m[1]);
 assert.equal(rows.length,11);
 for(const row of rows){
  assert.match(row,/^<th scope="row">[^<]+<\/th>/);
  const cells=[...row.matchAll(/<td>([\s\S]*?)<\/td>/g)].map(m=>m[1]);
  assert.equal(cells.length,5);
  for(const cell of cells){
   assert.ok(text(cell)&&text(cell)!=='No',`empty or bare "No" cell in ${text(row)}`);
   assert.doesNotMatch(cell,/[✗✘×]/);
   if(cell.includes('✓'))assert.match(cell,/<span class="sr">Yes<\/span>/);
  }
 }
});

test('site design: every agent has a logo, and only the providers the runner accepts are said to run tasks',()=>{
 const items=[...section('how','task').matchAll(/<li><span class="plate"><img src="\.\.\/\.\.\/\.\.\/(site\/assets\/agents\/[a-z-]+\.svg)"[\s\S]*?<h4>([^<]+)<\/h4><p>([\s\S]*?)<\/p>/g)];
 assert.equal(items.length,7);
 for(const [,file] of items){
  const svg=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  assert.match(svg,/<svg/);assert.doesNotMatch(svg,/<script|href="http|url\(http/);
 }
 const onSite={claude:'Claude Code',agy:'Antigravity CLI',codex:'Codex CLI',opencode:'OpenCode',copilot:'GitHub Copilot CLI',gemini:'Gemini CLI'};
 assert.deepEqual(Object.keys(PROVIDERS).sort(),Object.keys(onSite).sort(),'the providers changed: update the agent list on the site');
 assert.deepEqual(items.filter(m=>m[3].startsWith('Runs tasks')).map(m=>m[2]),Object.values(onSite));
 assert.deepEqual(items.filter(m=>m[3].includes('Experimental')).map(m=>m[2]),['OpenCode','Gemini CLI']);
});

test('site design: the task section names the three routes',()=>{
 const task=section('task','night');
 for(const route of ['code','ui','light'])assert.ok(task.includes(`<code>Route: ${route}</code>`),route);
});
