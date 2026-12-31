import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {prepare} from '../tools/prepare-pages.mjs';

test('Pages builder keeps source private, adds absolute canonical and images, sitemap only to new output',()=>{
 const root=mkdtempSync(join(tmpdir(),'hc-pages-')),source=join(root,'site'),output=join(root,'output');
 try{
  mkdirSync(source);mkdirSync(join(source,'assets'));writeFileSync(join(source,'assets','social-preview.png'),'fixture');
  const page='<!doctype html><head><meta name="robots" content="noindex, nofollow"><meta property="og:image" content="assets/social-preview.png"><script type="application/ld+json">{"name":"Test"}</script></head><body>Test</body>';
  writeFileSync(join(source,'index.html'),page);writeFileSync(join(source,'proof.html'),page);
  const pages=prepare({source,output,baseUrl:'https://example.github.io/handoff-chains/',repository:'https://github.com/example/handoff-chains'});
  assert.deepEqual(pages,['https://example.github.io/handoff-chains/','https://example.github.io/handoff-chains/proof.html']);
  const after=readFileSync(join(output,'index.html'),'utf8');assert.match(after,/content="index, follow"/);
  assert.match(after,/https:\/\/example.github.io\/handoff-chains\/assets\/social-preview.png/);
  assert.match(after,/rel="canonical"/);assert.match(after,/codeRepository/);
  assert.match(readFileSync(join(output,'sitemap.xml'),'utf8'),/proof.html/);
  assert.equal(readFileSync(join(source,'index.html'),'utf8'),page);
  assert.throws(()=>prepare({source,output,baseUrl:'https://example.com',repository:'https://github.com/example/r'}),/new directory/);
 }finally{rmSync(root,{recursive:true,force:true})}
});
