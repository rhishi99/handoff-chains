// node build.cjs -> index.html (page) and how-it-works.svg (README image)
const fs=require('fs'),path=require('path'),f=require('./flow.cjs'),at=n=>path.join(__dirname,n);
const v=JSON.parse(fs.readFileSync(at('logos.json'),'utf8')).steps,put={'/*SYMBOLS*/':`<symbol id="steps" viewBox="${v.vb}">${v.body}</symbol>`,'/*WIDE*/':f.wide(),'/*TALL*/':f.tall()};
fs.writeFileSync(at('index.html'),Object.entries(put).reduce((s,[k,x])=>s.replace(k,()=>x),fs.readFileSync(at('page.html'),'utf8')));
fs.writeFileSync(at('how-it-works.svg'),f.wide());
