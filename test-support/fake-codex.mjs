// Stands in for `codex exec --json ... -`. Plays one scripted turn per call; no network, no tokens.
import fs from 'node:fs';
import path from 'node:path';
const [dir,...args]=process.argv.slice(2),n=fs.readdirSync(dir).filter(f=>f.startsWith('prompt-')).length;
fs.writeFileSync(path.join(dir,'prompt-'+n+'.txt'),fs.readFileSync(0,'utf8'));
fs.writeFileSync(path.join(dir,'args-'+n+'.json'),JSON.stringify(args));
const a=JSON.parse(fs.readFileSync(path.join(dir,'script.json'),'utf8'))[n]??{answer:'nothing scripted'};
for(const [f,t] of Object.entries(a.write??{})){fs.mkdirSync(path.dirname(path.resolve(f)),{recursive:true});fs.writeFileSync(f,t)}
const say=e=>console.log(JSON.stringify(e)),item=i=>say({type:'item.completed',item:i});
console.log('not a JSON line');
say({type:'thread.started',thread_id:'x'});
item({id:'item_0',type:'error',message:'rate limit: only a note',severity:'warning'});
item({id:'item_1',type:'agent_message',text:'I will check it.',phase:'commentary'});
item({id:'item_2',type:'command_execution',command:'git diff',aggregated_output:a.output??'',exit_code:0,status:'completed'});
if(a.fail){
  say({type:'error',message:a.fail});say({type:'turn.failed',error:{message:a.fail}});process.exitCode=1;
}else{
  item({id:'item_3',type:'agent_message',text:a.answer??'done',phase:'final_answer'});
  item({id:'item_4',type:'agent_message',text:'A later remark.',phase:'commentary'});
  say({type:'turn.completed',usage:{input_tokens:56482,cached_input_tokens:53511,output_tokens:191}});
}
