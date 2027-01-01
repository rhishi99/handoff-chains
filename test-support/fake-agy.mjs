// Stands in for `agy --no-server -p <prompt>`. Plays one scripted turn per call; no network, no tokens.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const [dir,...args]=process.argv.slice(2),n=fs.readdirSync(dir).filter(f=>f.startsWith('prompt-')).length;
const file=/"(.+)"/.exec(args[args.indexOf('-p')+1])[1];
fs.writeFileSync(path.join(dir,'prompt-'+n+'.txt'),fs.readFileSync(file,'utf8'));
fs.writeFileSync(path.join(dir,'args-'+n+'.json'),JSON.stringify(args));
fs.writeFileSync(path.join(dir,'stdin-'+n+'.txt'),fs.readFileSync(0,'utf8')); // returns only when input is closed
const a=JSON.parse(fs.readFileSync(path.join(dir,'script.json'),'utf8'))[n]??{answer:'nothing scripted'};
for(const [f,t] of Object.entries(a.write??{})){fs.mkdirSync(path.dirname(path.resolve(f)),{recursive:true});fs.writeFileSync(f,t)}
if(a.git){const r=spawnSync('git',a.git,{encoding:'utf8'});fs.writeFileSync(path.join(dir,'git-'+n+'.txt'),r.status+'\n'+r.stderr)}
if(a.fail){process.stderr.write(a.fail+'\n');process.exit(1)}
console.log(a.answer??'done');
