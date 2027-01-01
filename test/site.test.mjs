import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {build} from '../tools/build-site.mjs';
import {prepare} from '../tools/prepare-pages.mjs';

const site=fileURLToPath(new URL('../site/',import.meta.url));
const read=file=>readFileSync(join(site,file),'utf8');
const pages=readdirSync(site).filter(file=>file.endsWith('.html'));

// Everything a page loads or links to. Inline scripts are code, not markup, so their bodies are left out.
function named(html){
 const markup=html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/g,'$1</script>');
 const loaded=[],linked=[];
 for(const [,tag,attributes] of markup.matchAll(/<([a-z][\w-]*)\b([^<>]*)>/gi)){
  for(const [,name,value] of attributes.matchAll(/\s(src|href|poster|srcset|data|content)="([^"]*)"/g)){
   if(name==='content'){if(/(?:og|twitter):image"/.test(attributes))loaded.push(value)}
   else (name==='href'&&tag==='a'?linked:loaded).push(value);
  }
 }
 for(const [,value] of markup.matchAll(/url\(\s*["']?([^"')]+)/g))loaded.push(value);
 for(const [,value] of markup.matchAll(/@import\s+["']([^"']+)/g))loaded.push(value);
 return {loaded,linked};
}
const remote=value=>/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value);

test('site: index.html is what build-site.mjs makes from the approved page',()=>{
 assert.equal(read('index.html'),build());
});

test('site: no page loads a script, style, font or image from another server',()=>{
 assert.ok(pages.includes('index.html')&&pages.includes('proof.html'));
 for(const page of pages){
  for(const value of named(read(page)).loaded)assert.ok(!remote(value),`${page} loads ${value}`);
 }
});

test('site: every local file a page names exists',()=>{
 for(const page of pages){
  const {loaded,linked}=named(read(page));
  for(const value of [...loaded,...linked]){
   const [file,anchor]=value.split('#');
   if(remote(value))continue;
   if(file)assert.ok(existsSync(join(site,file)),`${page} names missing ${file}`);
   if(anchor&&(file||page).endsWith('.html'))assert.ok(read(file||page).includes(`id="${anchor}"`),`${page} links to missing #${anchor}`);
  }
 }
});

test('site: bundled files match the sha256 values in the vendor manifest',()=>{
 const {packages}=JSON.parse(read('assets/vendor-manifest.json'));
 const files=packages.flatMap(entry=>{
  assert.ok(entry.version&&entry.source,entry.package);
  return entry.files;
 });
 for(const {path,sha256} of files)assert.equal(createHash('sha256').update(readFileSync(join(site,path))).digest('hex'),sha256,path);
 const listed=files.map(file=>file.path);
 for(const folder of ['assets/fonts','assets/vendor'])for(const file of readdirSync(join(site,folder)))assert.ok(listed.includes(`${folder}/${file}`),file);
});

test('site: the text is there without scripts, and the test record is linked',()=>{
 const index=read('index.html');
 assert.equal(index.match(/<div class="row (?:landed|parked)"/g)?.length,5);
 assert.match(index,/<p class="say" id="say">Finished\./);
 assert.match(index,/<footer>.*<a href="proof\.html">Test record<\/a>.*<\/footer>/);
});

test('site: prepare() accepts the site',()=>{
 const root=mkdtempSync(join(tmpdir(),'hc-site-pages-'));
 try{
  const made=prepare({source:site,output:join(root,'output'),baseUrl:'https://example.com/site/',repository:'https://github.com/example/repo'});
  assert.equal(made.length,pages.length);
 }finally{rmSync(root,{recursive:true,force:true})}
});

test('site: without scripts, controls that need them are hidden',()=>{
 const index=read('index.html');
 assert.match(index,/<\/style><noscript><style>button,\.play,\.js\{display:none\}<\/style><\/noscript><\/head>/);
 assert.match(index,/<span class="js">Drag the slider [^<]*<\/span>/);
});

test('site: commands and flags do not wrap inside a name',()=>{
 const index=read('index.html');
 assert.match(index,/\.nw,td code\{white-space:nowrap\}/);
 assert.match(index,/chains\/night <span class="nw">--allow-agent<\/span><\/p>/);
 assert.match(index,/<pre id="cmd">git clone https:\/\/github\.com\/rhishi99\/<wbr><span class="nw">handoff-chains<\/span>/);
});

// Three browsers starting at once can take more than the 10 s limit for other actions to load the first page.
test('site: the browser check gives a page load longer than a click',()=>{
 const check=readFileSync(new URL('../tools/check-site.py',import.meta.url),'utf8');
 const limit=pattern=>Number(check.match(pattern)?.[1]);
 assert.ok(limit(/page\.goto\(base \+ name, timeout=(\d+)\)/)>=30000);
 assert.equal(limit(/context\.set_default_timeout\((\d+)\)/),10000);
});
