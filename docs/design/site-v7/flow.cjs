// The "how it works" motion diagram. One timeline, two layouts, CSS keyframes only,
// because the same file must also move inside a README image, where scripts do not run.
//   wide() and tall() return inline SVG for the page; `node flow.cjs out.svg` writes the README file.
const F=['01-cart-fee.md','02-search.md','03-export.md','04-login.md'];
const r=n=>Math.round(n*100)/100;
// Steps of the story: [task, place, seconds to travel, seconds to stay, caption]
const SAY=['Each task is a short text file in one folder.','A new Claude Code session gets this one task.','Your own tests check the result.','If you ask for it, a second session reviews.','It passed, so it is committed. Next task.','This one fails your tests. It gets one repair.','Still failing. It is set aside for you.','Done. Review one branch. One task needs you.'];
const S=[];const add=(...a)=>S.push(a);
add(0,'run',.6,1.3,1);add(0,'test',.5,1.2,2);add(0,'rev',.5,1.2,3);add(0,'land',.6,.9,4);
add(1,'run',.5,.6,1);add(1,'test',.4,.5,2);add(1,'rev',.4,.5,3);add(1,'land',.5,.4,4);
add(2,'run',.5,.6,1);add(2,'test',.4,1,5,'bad');add(2,'run',.5,.9,5,'fix');add(2,'test',.4,.8,6,'bad');add(2,'aside',.7,1.1,6);
add(3,'run',.5,.5,1);add(3,'test',.4,.5,2);add(3,'rev',.4,.5,3);add(3,'land',.5,.4,4);
const LEAD=1.2,HOLD=3.2,GONE=.5;
const T=LEAD+S.reduce((a,s)=>a+s[2]+s[3],0)+HOLD+GONE;
const pc=t=>r(t/T*100)+'%';
function build(id,L){
  const css=[],kf=(name,rows)=>css.push(`@keyframes ${id}${name}{${rows.map(([t,c])=>`${pc(Math.max(0,Math.min(T,t)))}{${c}}`).join('')}}`);
  const anim=name=>`animation:${id}${name} ${r(T)}s infinite`;
  const at=(p,i)=>{const [x,y,k=1]=L.place(p,i);return `transform:translate(${x}px,${y}px) scale(${k})`};
  const end=i=>i===2?'aside':'land',ease=';animation-timing-function:cubic-bezier(.5,0,.15,1)';
  const moves=F.map((_,i)=>[[0,at('in',i)+';opacity:0'],[GONE,at('in',i)+';opacity:1']]),on={run:[],test:[],rev:[],land:[],aside:[]},says=[[0,0]],bad=[],good=[],fix=[];
  let t=LEAD;
  for(const [i,p,go,stay,say,mark] of S){
    moves[i].push([t,at(moves[i].p??'in',i)+';opacity:1'+ease]);
    const via=L.via?.(moves[i].p,p);if(via)via.forEach((v,n)=>moves[i].push([t+go*(n+1)/(via.length+1),`transform:translate(${v[0]}px,${v[1]}px) scale(${v[2]});opacity:1`]));
    moves[i].push([t+go,at(p,i)+';opacity:1']);moves[i].p=p;
    on[p].push([t+go*.6,t+go+stay]);
    if(mark==='bad')bad.push([t+go+.25,t+go+stay]);else if(p==='test')good.push([t+go+.25,t+go+stay]);
    if(mark==='fix')fix.push([t,t+go+stay]);
    if(says.at(-1)[1]!==say)says.push([t,say]);t+=go+stay;
  }
  says.push([t,7]);const fin=t+HOLD;
  const pulse=(name,spans)=>{const rows=[[0,'opacity:0']];for(const[a,b]of spans)rows.push([a,'opacity:0'],[a+.18,'opacity:1'],[b,'opacity:1'],[b+.18,'opacity:0']);rows.push([T,'opacity:0']);kf(name,rows.sort((a,b)=>a[0]-b[0]))};
  moves.forEach((m,i)=>{m.push([fin,at(end(i),i)+';opacity:1'],[T,at(end(i),i)+';opacity:0']);kf('m'+i,m)});
  for(const k in on)pulse('o-'+k,on[k]);pulse('bad',bad);pulse('good',good);pulse('fix',fix);
  kf('red',[[0,'opacity:0'],[bad[0][0],'opacity:0'],[bad[0][0]+.2,'opacity:1'],[T,'opacity:1']]);
  SAY.forEach((_,k)=>{const sp=[];says.forEach(([a,s],n)=>{if(s===k)sp.push([a,(says[n+1]?.[0]??T-.2)-.2])});
    const rows=[[0,`opacity:${k===0?1:0}`]];for(const[a,b]of sp){if(a>0)rows.push([a,'opacity:0'],[a+.2,'opacity:1']);rows.push([b,'opacity:1'],[b+.2,'opacity:0'])}if(k)rows.push([T,'opacity:0']);else rows.push([T-.2,'opacity:0'],[T,'opacity:1']);kf('s'+k,rows)});
  const arrow=(d,c='')=>`<path class="${id}a ${c}" d="${d}" marker-end="url(#${id}h)"/>`;
  const box=(k,b)=>`<rect class="${id}b" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="16"/><rect class="${id}g" style="${anim('o-'+k)}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="16"/><text class="${id}t" x="${b.tx}" y="${b.ty}"${b.mid?' text-anchor="middle"':''}>${b.t}</text>${b.s?`<text class="${id}n" x="${b.tx}" y="${b.ty+20}"${b.mid?' text-anchor="middle"':''}>${b.s}</text>`:''}`;
  const style=`.${id}b{fill:#15181b;stroke:#3a4047}.${id}g{fill:none;stroke:#e6e9ec;stroke-width:2.5;opacity:0}.${id}t{fill:#eceef0;font:600 ${L.fs}px "Host Grotesk","Segoe UI",Helvetica,Arial,sans-serif}.${id}n{fill:#adb3bb;font:400 ${L.fn}px "Host Grotesk","Segoe UI",Helvetica,Arial,sans-serif}.${id}a{fill:none;stroke:#7b828b;stroke-width:1.8}.${id}d{stroke:#e6a3b4;stroke-dasharray:5 5}.${id}p{fill:#e6a3b4}.${id}c rect{fill:#d3d6db}.${id}c text{fill:#0a0b0c;font:500 13px "Geist Mono",Consolas,Menlo,monospace}.${id}c .${id}r{fill:#e6a3b4}.${id}s{fill:#eceef0;font:600 ${L.say}px "Host Grotesk","Segoe UI",Helvetica,Arial,sans-serif;opacity:0}.${id}v{opacity:0}
${css.join('\n')}
@media(prefers-reduced-motion:reduce){.${id} *{animation:none!important}.${id}l{opacity:1!important}}`;
  const mark=(x,y)=>`<g class="${id}v" style="${anim('good')}"><circle cx="${x}" cy="${y}" r="13" fill="#b9d49a"/><path d="M${x-6} ${y}l4 5 8-9" fill="none" stroke="#0a0b0c" stroke-width="2.6"/></g><g class="${id}v" style="${anim('bad')}"><circle cx="${x}" cy="${y}" r="13" fill="#e6a3b4"/><path d="M${x-5} ${y-5}l10 10m0-10l-10 10" fill="none" stroke="#0a0b0c" stroke-width="2.6"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="${id}" viewBox="0 0 ${L.w} ${L.h}" role="img" aria-label="Task files go one at a time through a new Claude Code session, your tests and, if you ask for it, a review. Passing work lands on one branch, failing work is set aside."><style>${style}</style><defs><marker id="${id}h" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="#9aa1a9"/></marker></defs>
<rect width="${L.w}" height="${L.h}" rx="26" fill="#0a0b0c"/>${Object.entries(L.box).map(([k,b])=>box(k,b)).join('')}
${L.arrows.map(a=>arrow(...a)).join('')}${arrow(L.fix,id+'d')}<path class="${id}a ${id}v" style="stroke:#e6a3b4;stroke-width:3;${anim('fix')}" d="${L.fix}"/>${L.notes.map(([x,y,s,a='middle'])=>`<text class="${id}n ${id}p" x="${x}" y="${y}" text-anchor="${a}">${s}</text>`).join('')}
${F.map((f,i)=>`<g class="${id}c" style="${at(end(i),i)};${anim('m'+i)}"><rect x="-64" y="-17" width="128" height="34" rx="7"/>${i===2?`<rect class="${id}r" style="${anim('red')}" x="-64" y="-17" width="128" height="34" rx="7"/>`:''}<text y="4.5" text-anchor="middle">${f}</text></g>`).join('')}
${mark(...L.mark)}${SAY.map((s,k)=>`<text class="${id}s${k===7?` ${id}l`:''}" style="${anim('s'+k)}" x="${L.w/2}" y="${L.sy}" text-anchor="middle">${s}</text>`).join('')}</svg>`;
}
const B=(x,t,s)=>({x,y:60,w:172,h:136,t,s,tx:x+86,ty:92,mid:1});
const wide=()=>build('fw',{w:1160,h:432,fs:17,fn:14.5,say:25,sy:404,
  box:{in:{x:24,y:36,w:172,h:236,t:'Your task folder',tx:110,ty:68,mid:1},run:B(256,'Claude Code','new session each time'),test:B(488,'Your tests','run by the tool'),rev:B(720,'Review','if you ask for it'),land:{x:952,y:36,w:184,h:236,t:'One Git branch',tx:1044,ty:68,mid:1},aside:{x:488,y:262,w:172,h:92,t:'Set aside for you',tx:574,ty:290,mid:1}},
  place:(p,i)=>p==='in'?[110,104+i*42]:p==='land'?[1044,112+(i>2?2:i)*48]:p==='aside'?[574,322]:[{run:342,test:574,rev:806}[p],160],
  arrows:[['M200 128H250'],['M432 114H482'],['M664 128H714'],['M896 128H946'],['M574 200V256','fwd']],fix:'M482 172H438',notes:[[590,236,'still fails','start'],[460,222,'one repair']],mark:[646,74]});
const H=(y,t,s)=>({x:44,y,w:304,h:72,t,s,tx:60,ty:y+31});
const tall=()=>build('fn',{w:360,h:664,fs:16,fn:13,say:15.5,sy:642,
  box:{in:{x:12,y:12,w:336,h:126,t:'Your task folder',tx:28,ty:38},run:H(168,'Claude Code','new session'),test:H(270,'Your tests','run by the tool'),rev:H(372,'Review','if you ask for it'),aside:{x:12,y:474,w:160,h:138,t:'Set aside for you',tx:92,ty:500,mid:1},land:{x:188,y:474,w:160,h:138,t:'One Git branch',tx:268,ty:500,mid:1}},
  place:(p,i)=>p==='in'?[i%2?262:98,66+(i>>1)*42]:p==='land'?[268,526+(i>2?2:i)*32,.86]:p==='aside'?[92,540]:[270,{run:204,test:306,rev:408}[p]],
  via:(a,b)=>b==='aside'?[[28,330,.25],[28,440,.25]]:null,
  arrows:[['M196 140V163'],['M180 242V265'],['M180 344V367'],['M268 446V469'],['M44 306H28V469','fnd']],fix:'M230 268V244',notes:[[242,261,'one repair','start']],mark:[336,276]});
module.exports={wide,tall};
if(require.main===module)require('fs').writeFileSync(process.argv[2],wide());
