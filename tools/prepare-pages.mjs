#!/usr/bin/env node
/** Build a publish-ready COPY of the private source-preview site. Never deploys. */
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync, lstatSync } from 'node:fs';
import {resolve,relative,join,sep,isAbsolute} from 'node:path';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';

const escape=(value)=>value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function checkedURL(value,kind){
  const u=new URL(value);
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error(kind+' must be an HTTPS URL without credentials, query or fragment');
  if(kind==='repository'&&(u.hostname!=='github.com'||!/^\/[^/]+\/[^/]+\/?$/.test(u.pathname)))throw Error('Expected a GitHub repository URL');
  return u.href.replace(/\/$/,'');
}
function assertRegularTree(root){
  const stat=lstatSync(root);if(stat.isSymbolicLink())throw Error('Source site cannot contain symbolic links');
  if(stat.isDirectory()){for(const file of readdirSync(root))assertRegularTree(join(root,file));}
  else if(!stat.isFile())throw Error('Source site contains a non-regular file');
}
export function prepare({source,output,baseUrl,repository}){
  const src=resolve(source),out=resolve(output);
  const inside=(a,b)=>{const r=relative(a,b);return !r||(!r.startsWith('..'+sep)&&r!=='..'&&!isAbsolute(r));}; // relative() is absolute across Windows drives
  if(inside(src,out)||inside(out,src)||existsSync(out))throw Error('Output must be a new directory outside the source');
  const base=checkedURL(baseUrl,'base URL')+'/',repo=checkedURL(repository,'repository');
  assertRegularTree(src);
  cpSync(src,out,{recursive:true,errorOnExist:true});
  const pages=readdirSync(out).filter(x=>/^[a-z0-9-]+\.html$/.test(x)).sort();
  if(!pages.includes('index.html'))throw Error('Source site must contain index.html');
  const canonical=[];
  for(const file of pages){
    const pathname=file==='index.html'?'':file;
    const url=new URL(pathname,base).href;
    canonical.push(url);
    let html=readFileSync(join(out,file),'utf8');
    if(!/<meta name="robots" content="noindex, nofollow">/i.test(html))throw Error(file+' is not the expected private source preview');
    html=html.replace(/<meta name="robots" content="noindex, nofollow">/i,'<meta name="robots" content="index, follow">');
    html=html.replace(/(<meta (?:property="og:image"|name="twitter:image") content=")([^"]+)(")/g,(_,a,v,b)=>a+escape(new URL(v,base).href)+b);
    html=html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,(_,json)=>{
      const data=JSON.parse(json);data.url=url;data.codeRepository=repo;
      return '<script type="application/ld+json">\n'+JSON.stringify(data,null,2).replaceAll('<','\\u003c')+'\n</script>';
    });
    html=html.replace('</head>','<link rel="canonical" href="'+escape(url)+'">\n<meta property="og:url" content="'+escape(url)+'">\n</head>');
    writeFileSync(join(out,file),html);
  }
  writeFileSync(join(out,'robots.txt'),'User-agent: *\nAllow: /\nSitemap: '+base+'sitemap.xml\n');
  writeFileSync(join(out,'sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+canonical.map(x=>'  <url><loc>'+escape(x)+'</loc></url>').join('\n')+'\n</urlset>\n');
  writeFileSync(join(out,'.nojekyll'),'');
  return canonical;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  try{
    const {values}=parseArgs({options:{source:{type:'string'},output:{type:'string'},'base-url':{type:'string'},repository:{type:'string'}}});
    if(!values.source||!values.output||!values['base-url']||!values.repository)throw Error('Pass --source, --output, --base-url and --repository');
    console.log(JSON.stringify({prepared:prepare({source:values.source,output:values.output,baseUrl:values['base-url'],repository:values.repository})},null,2));
  }catch(e){console.error(e.message);process.exitCode=1;}
}
