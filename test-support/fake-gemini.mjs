// Stands in for `gemini ... --output-format stream-json`. Plays one scripted turn per call; no network, no tokens.
import fs from 'node:fs';
import path from 'node:path';
const [dir,...args]=process.argv.slice(2),n=fs.readdirSync(dir).filter(f=>f.startsWith('prompt-')).length;
fs.writeFileSync(path.join(dir,'prompt-'+n+'.txt'),fs.readFileSync(0,'utf8'));
fs.writeFileSync(path.join(dir,'args-'+n+'.json'),JSON.stringify(args));
fs.writeFileSync(path.join(dir,'env-'+n+'.json'),JSON.stringify(process.env));
const a=JSON.parse(fs.readFileSync(path.join(dir,'script.json'),'utf8'))[n]??{answer:'nothing scripted'};
for(const [f,t] of Object.entries(a.write??{})){fs.mkdirSync(path.dirname(path.resolve(f)),{recursive:true});fs.writeFileSync(f,t)}
const say=e=>console.log(JSON.stringify(e)),message=(content,role='assistant')=>say({type:'message',role,content,...(role==='assistant'?{delta:true}:{})});
const tool=()=>{say({type:'tool_use',tool_name:'shell',tool_id:'t1',parameters:{}});say({type:'tool_result',tool_id:'t1',status:'success',output:a.output??''})};
if(a.signedOut){
  console.log('Opening authentication page in your browser. Do you want to continue? [Y/n]: '+(a.signedOut===true?'':a.signedOut));process.exitCode=41;
}else{
  say({type:'init',session_id:'x',model:'m'});
  message('VERDICT: FIX from the user message','user');
  if(a.answer!=='')message('I will check it.');
  tool();
  say({type:'error',severity:'warning',message:a.warning??'rate limit: only a note'});
  if(a.stderr)console.error(a.stderr);
  if(a.fail){
    say({type:'result',status:'error',error:{type:a.type??'Error',message:a.fail}});process.exitCode=1;
  }else{
    const text=a.answer??'done';
    if(text){message(text.slice(0,3));message(text.slice(3))}
    tool();
    say({type:'result',status:a.status??'success',stats:{total_tokens:10,input_tokens:8,output_tokens:2}});
    process.exitCode=a.exitCode??0;
  }
}
