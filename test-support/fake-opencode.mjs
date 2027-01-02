// Stands in for `opencode run ... --format json`. Plays one scripted turn per call; no network, no tokens.
import fs from 'node:fs';
import path from 'node:path';
const [dir,...args]=process.argv.slice(2),n=fs.readdirSync(dir).filter(f=>f.startsWith('prompt-')).length;
const prompt=fs.readFileSync(0,'utf8');
fs.writeFileSync(path.join(dir,'prompt-'+n+'.txt'),prompt);
fs.writeFileSync(path.join(dir,'args-'+n+'.json'),JSON.stringify(args));
const a=JSON.parse(fs.readFileSync(path.join(dir,'script.json'),'utf8'))[n]??{answer:'nothing scripted'};
for(const [f,t] of Object.entries(a.write??{})){fs.mkdirSync(path.dirname(path.resolve(f)),{recursive:true});fs.writeFileSync(f,t)}
const say=e=>console.log(JSON.stringify(e));
const finish=(reason,input)=>say({type:'step_finish',part:{reason,type:'step-finish',tokens:{input,output:100,reasoning:10,cache:{write:5,read:1000}},cost:0}});
console.log('not a JSON line');
say({type:'step_start',part:{messageID:'m1',type:'step-start'}});
say({type:'tool_use',part:{type:'tool',tool:'edit',callID:'c1',state:{status:'completed',input:{},output:a.output??'ok'}}});
finish('tool-calls',a.context??2000);
if(a.log)console.error('timestamp=2027-01-01T19:04:04Z level=ERROR message="stream error" error.error="'+a.log+'"');
if(a.hang)setInterval(()=>{},1000); // until the runner ends the session
else if(a.fail)say({type:'error',error:{name:'APIError',data:{message:a.fail}}}); // exit code 0, as OpenCode can
else{
  say({type:'text',part:{type:'text',text:a.answer??'done'}});
  finish('stop',500);
}
