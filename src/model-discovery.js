import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {resolveInvocation,resolveTrustedNative} from './platform.js';

const catalogUrl='https://opencode.ai/inference/v1/models';
const validModel=/^opencode\/[A-Za-z0-9._-]+$/;
const proxyEnv=new Set(['PATH','SYSTEMROOT','WINDIR','SYSTEMDRIVE','COMSPEC','PATHEXT','TEMP','TMP','TMPDIR','LANG','LC_ALL','SSL_CERT_FILE','SSL_CERT_DIR','NODE_EXTRA_CA_CERTS','HTTPS_PROXY','HTTP_PROXY','NO_PROXY','ALL_PROXY','https_proxy','http_proxy','no_proxy','all_proxy']);

export function zeroPriceTextModels(catalog) {
  if(!catalog||!Array.isArray(catalog.data))throw Error('Unrecognized official catalog; refusing to assume any model is free');
  return [...new Set(catalog.data.filter(m=>{
    if(m?.owned_by!=='opencode'||typeof m.id!=='string'||!validModel.test('opencode/'+m.id))return false;
    const cost=m.cost?.text, input=cost?.input, output=cost?.output;
    if(input?.price!==0||output?.price!==0)return false;
    // Refuse any listed nonzero or unknown input/output cache price, and
    // tiered models unless their additional prices have been reviewed.
    for(const entry of [input,output]){
      if(entry.tiers!==undefined||entry.tier!==undefined)return false;
      if(entry.cache!==undefined && (!entry.cache||typeof entry.cache!=='object'||Object.values(entry.cache).some(x=>x!==0)))return false;
      if(Object.keys(entry).some(k=>!['price','cache'].includes(k)))return false;
    }
    if(Object.keys(cost).some(k=>!['input','output'].includes(k)))return false;
    return true;
  }).map(m=>'opencode/'+m.id))].sort();
}

export function parseSignedOutModels(output) {
  return [...new Set(String(output).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'').split(/\r?\n/).map(s=>s.trim()).filter(s=>validModel.test(s)))].sort();
}
export function intersectFreeModels(catalog,cliOutput) {
  const zero=new Set(zeroPriceTextModels(catalog));
  return parseSignedOutModels(cliOutput).filter(m=>zero.has(m));
}
export function selectFreeModel(models,preferred) {
  if(!models.length)throw Error('No model is both catalog-zero-priced and visible signed out; no fallback selected');
  if(preferred!==undefined){
    if(!models.includes(preferred))throw Error('Preferred model is not verified free in this discovery: '+preferred);
    return preferred;
  }
  return [...models].sort()[0];
}
function probe(program,args,options={}) {
  try{
    const resolved=program==='git'?{command:resolveTrustedNative('git',options.env),args}:resolveInvocation(program,args,{cwd:options.cwd,env:options.env});
    const r=spawnSync(resolved.command,resolved.args,{encoding:'utf8',timeout:options.timeout??10000,maxBuffer:1024*1024,shell:false,windowsHide:true,...options});
    return {status:r.status,stdout:r.stdout??'',error:r.error?.message,signal:r.signal};
  }catch(e){return {status:null,stdout:'',error:e.message,signal:null}}
}
function isolatedEnv(home,source=process.env) {
  const env=Object.fromEntries(Object.entries(source).filter(([k,v])=>proxyEnv.has(k.toUpperCase())&&typeof v==='string'));
  // No provider credentials, login tokens or inherited tool config.
  Object.assign(env,{HOME:home,USERPROFILE:home,APPDATA:join(home,'config'),LOCALAPPDATA:join(home,'data'),XDG_CONFIG_HOME:join(home,'config'),XDG_DATA_HOME:join(home,'data'),XDG_CACHE_HOME:join(home,'cache'),XDG_STATE_HOME:join(home,'state'),NO_COLOR:'1',TERM:'dumb'});
  return env;
}
function tempHome(){
  const home=mkdtempSync(join(tmpdir(),'hc-opencode-public-'));
  for(const name of ['config','data','cache','state'])mkdirSync(join(home,name));
  return home;
}
export async function discoverFreeOpenCode({bin=process.env.HANDOFF_CHAINS_OPENCODE_BIN||'opencode',preferred,fetcher=fetch}={}) {
  const home=tempHome();
  try{
    const version=probe(bin,['--version'],{cwd:home,env:isolatedEnv(home)});
    if(version.status!==0)throw Error('OpenCode not available; install the official CLI or set HANDOFF_CHAINS_OPENCODE_BIN');
    const listed=probe(bin,['--pure','models','opencode'],{cwd:home,env:isolatedEnv(home),timeout:45000});
    if(listed.status!==0)throw Error('Anonymous OpenCode model listing failed; no free model selected');
    const response=await fetcher(catalogUrl,{headers:{accept:'application/json'},signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error('Official pricing catalog unavailable (HTTP '+response.status+'); no free model selected');
    const catalog=await response.json();
    const models=intersectFreeModels(catalog,listed.stdout);
    return {opencodeVersion:version.stdout.trim().split('\n').at(-1),checkedAt:new Date().toISOString(),catalogUrl,
      signedOutCatalogCount:parseSignedOutModels(listed.stdout).length,models,selected:selectFreeModel(models,preferred),
      scope:'Zero-price text catalog plus anonymous CLI listing, not an inference test or guarantee of quota. Recheck before use; never fall back to a paid model.'};
  }finally{rmSync(home,{recursive:true,force:true})}
}
export async function doctor({free=false,preferred}={}) {
  const git=probe('git',['--version']);
  const home=tempHome();
  let opencode;
  try {
    const v=probe(process.env.HANDOFF_CHAINS_OPENCODE_BIN||'opencode',['--version'],{cwd:home,env:isolatedEnv(home)});
    opencode={available:v.status===0,version:v.status===0?v.stdout.trim().split('\n').at(-1):null};
  }finally{rmSync(home,{recursive:true,force:true})}
  const result={node:process.version,platform:process.platform,git:{available:git.status===0,version:git.status===0?git.stdout.trim():null},opencode,freeDiscovery:null};
  if(free){
    try{result.freeDiscovery=await discoverFreeOpenCode({preferred});}
    catch(e){result.freeDiscovery={error:e.message,selected:null};}
  }
  return result;
}
