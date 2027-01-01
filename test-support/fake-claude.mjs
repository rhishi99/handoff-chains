// Stands in for `claude -p --output-format stream-json`. Plays one scripted turn per call; no network, no tokens.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const dir=process.argv[2],say=o=>fs.writeSync(1,JSON.stringify(o)+'\n');
const prompt=fs.readFileSync(0,'utf8'),n=fs.readdirSync(dir).filter(f=>f.startsWith('prompt-')).length;
fs.writeFileSync(path.join(dir,'prompt-'+n+'.txt'),prompt);
fs.writeFileSync(path.join(dir,'env-'+n+'.json'),JSON.stringify(process.env));
fs.writeFileSync(path.join(dir,'args-'+n+'.json'),JSON.stringify(process.argv.slice(3)));
const a=JSON.parse(fs.readFileSync(path.join(dir,'script.json'),'utf8'))[n]??{answer:'nothing scripted'};
const turn=(id,context,text,tool)=>say({type:'assistant',parent_tool_use_id:null,message:{id,usage:{input_tokens:2,cache_read_input_tokens:context-2,cache_creation_input_tokens:0,output_tokens:10},content:[{type:'text',text},...(tool?[{type:'tool_use',name:'Edit'}]:[])]}});
for(const [f,t] of Object.entries(a.write??{})){fs.mkdirSync(path.dirname(path.resolve(f)),{recursive:true});fs.writeFileSync(f,t)}
for(const f of a.remove??[])fs.rmSync(f);
if(a.link){fs.rmSync(a.link[0],{recursive:true,force:true});fs.symlinkSync(a.link[1],a.link[0],'junction')}
if(a.git){const r=spawnSync('git',a.git,{encoding:'utf8'});fs.writeFileSync(path.join(dir,'git-'+n+'.txt'),r.status+'\n'+r.stderr)}
if(a.fail){process.stderr.write(a.fail+'\n');process.exit(1)}
if(a.limit){
  if(a.limit.resetsAt)say({type:'rate_limit_event',rate_limit_info:{status:'rejected',resetsAt:a.limit.resetsAt}});
  say({type:'result',subtype:'success',is_error:true,result:a.limit.text});process.exit(1);
}
if(a.budget){turn('m1',40000,'working',true);say({type:'result',subtype:'error_max_budget_usd',is_error:true,total_cost_usd:a.cost,errors:['Reached maximum budget']});process.exit(1)}
turn('m1',a.context??40000,a.notes??'working',true);
say({type:'user',parent_tool_use_id:null,message:{content:[{type:'tool_result'}]}});
if(a.hang)await new Promise(r=>setTimeout(r,60000));
turn('m2',(a.context??40000)+500,a.answer??'done');
say({type:'result',subtype:'success',is_error:false,result:a.answer??'done',usage:{output_tokens:20},total_cost_usd:a.cost});
