// Stands in for `copilot ... --output-format json`. Plays one scripted turn per call; no network, no tokens.
import fs from 'node:fs';
import path from 'node:path';
const [dir,...args]=process.argv.slice(2),n=fs.readdirSync(dir).filter(f=>f.startsWith('prompt-')).length;
fs.writeFileSync(path.join(dir,'prompt-'+n+'.txt'),fs.readFileSync(0,'utf8'));
fs.writeFileSync(path.join(dir,'args-'+n+'.json'),JSON.stringify(args));
fs.writeFileSync(path.join(dir,'env-'+n+'.json'),JSON.stringify(process.env));
const a=JSON.parse(fs.readFileSync(path.join(dir,'script.json'),'utf8'))[n]??{answer:'nothing scripted'};
for(const [f,t] of Object.entries(a.write??{})){fs.mkdirSync(path.dirname(path.resolve(f)),{recursive:true});fs.writeFileSync(f,t)}
const say=(type,data)=>console.log(JSON.stringify({type,data}));
const message=(content,phase)=>say('assistant.message',{messageId:phase,content,toolRequests:[],phase});
const result=exitCode=>console.log(JSON.stringify({type:'result',exitCode,usage:{premiumRequests:1,totalApiDurationMs:11566}}));
console.log('not a JSON line');
message('I will check it.','commentary');
message('','commentary');
say('tool.execution_complete',{success:true,output:a.output??''});
if(a.fail){
  say('session.error',{errorType:'query',message:a.fail});result(1);process.exitCode=1;
}else if(a.stderr){
  console.error(a.stderr);process.exitCode=1;
}else{
  message(a.answer??'done','final_answer');
  message('','final_answer');
  result(a.exitCode??0);
}
