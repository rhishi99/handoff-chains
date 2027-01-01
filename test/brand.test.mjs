import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const steps=JSON.parse(read('docs/design/site-v7/logos.json')).steps.body
 .replaceAll('var(--l1)','#e4e6ea').replaceAll('var(--l2)','#8fc3cb').replaceAll('var(--l3)','#6a717a');
const logos=['assets/logo.svg','site/assets/logo.svg'];
const cards=['assets/banner.svg','site/assets/social-preview.svg'];

test('brand: both logo files are the same Steps mark with fixed colours',()=>{
 const [a,b]=logos.map(read);
 assert.equal(a,b);
 assert.ok(a.includes(steps));
});

test('brand: banner and social image show the mark, the name and the line at 1200 x 630',()=>{
 for(const file of cards){
  const svg=read(file);
  assert.match(svg,/^<svg [^>]*width="1200" height="630" viewBox="0 0 1200 630"/,file);
  assert.ok(svg.includes(steps),file);
  assert.match(svg,/>handoff chains<\/text>/,file);
  assert.match(svg,/>Chained execution of your tasks in AI agents<\/text>/,file);
 }
});

test('brand: the SVGs load nothing external and contain no script',()=>{
 for(const file of [...logos,...cards]){
  const svg=read(file);
  assert.doesNotMatch(svg,/<script|<foreignObject|\son\w+\s*=|javascript:|@import|<!ENTITY|<\?xml-stylesheet/i,file);
  const loaded=[...svg.matchAll(/(?:\b(?:href|src)\s*=\s*["']|url\(\s*["']?)([^"')]*)/g)].map(m=>m[1]);
  for(const value of loaded)assert.match(value,/^(?:#|data:font\/)/,`${file} loads ${value.slice(0,80)}`);
 }
});

test('brand: the social preview PNG is 1200 x 630',()=>{
 const png=readFileSync(new URL('../site/assets/social-preview.png',import.meta.url));
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1200,630]);
});
