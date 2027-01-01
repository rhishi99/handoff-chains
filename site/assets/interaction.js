/* Original, local-only product demonstration. Never invokes the engine or a model. */
(() => {
  const demo = document.getElementById('workflowDemo');
  const phases = {
    idle:{status:'Ready to run',description:'Start the simulated task graph. No agent or external command is called.',nodes:['pending','pending','pending','pending','pending'],events:[],receipt:['READY','0 / 2 gates passed','Start the simulated workflow.']},
    plan:{status:'Planning scope',description:'The graph is ready, and the initial task defines its permitted scope.',nodes:['active','pending','pending','pending','pending'],events:[['plan','running','active']],receipt:['RUNNING','Planning scope','The initial step is executing.']},
    parallel:{status:'Parallel lanes running',description:'Two independent, scoped lanes run at the same time.',nodes:['done','active','active','pending','pending'],events:[['plan','complete',''],['backend','running','active'],['docs','running','active']],receipt:['RUNNING','2 active lanes','Separate Git worktrees in this illustration.']},
    checking:{status:'Checking snapshots',description:'Configured gates verify each result before the graph can continue.',nodes:['done','done','done','pending','pending'],events:[['plan','complete',''],['backend / gate','exit 0',''],['docs / gate','exit 0','']],receipt:['CHECKED','2 / 2 gates passed','The accepted candidate snapshots passed configured checks.']},
    waiting:{status:'Waiting for approval',description:'Both lanes passed their checks. The chain will not continue until you approve.',nodes:['done','done','done','waiting','pending'],events:[['plan','complete',''],['backend / gate','exit 0',''],['docs / gate','exit 0',''],['owner','waiting','wait']],receipt:['SAVED','2 / 2 gates passed','Approval is required before proof is recorded.']},
    resuming:{status:'Resuming saved run',description:'The operator approved the saved checkpoint. Completed lanes are not replayed.',nodes:['done','done','done','done','active'],events:[['plan','complete',''],['backend / gate','exit 0',''],['docs / gate','exit 0',''],['owner','approved',''],['proof','recording','active']],receipt:['APPROVED','Checkpoint unlocked','Only the remaining task is eligible to execute.']},
    complete:{status:'Workflow complete',description:'The simulated workflow completed with an approval and retained evidence. Run the example again whenever you want.',nodes:['done','done','done','done','done'],events:[['plan','complete',''],['backend / gate','exit 0',''],['docs / gate','exit 0',''],['owner','approved',''],['proof','recorded','']],receipt:['COMPLETE','Receipt recorded','Illustrative accepted-tree proof saved.']}
  };
  if (demo) {
    const run=document.getElementById('demo-run'),approve=document.getElementById('demo-approve'),reset=document.getElementById('demo-reset');
    const nodeIds=['plan','backend','docs','approval','proof'];
    let timer=0;
    const setPhase=(phase)=>{
      const model=phases[phase]; demo.dataset.phase=phase;
      document.getElementById('demo-status').textContent=model.status;
      document.getElementById('demo-description').textContent=model.description;
      nodeIds.forEach((id,index)=>{
        const node=demo.querySelector('[data-node="'+id+'"]'), state=model.nodes[index];
        node.dataset.state=state;
        const label=state==='done'?(id==='backend'||id==='docs'?'Pass':id==='approval'?'Approved':'Complete'):state==='active'?'Running':state==='waiting'?'Waiting':'Pending';
        node.querySelector('.node-state').textContent=label;
      });
      const eventStack=document.getElementById('demo-events');
      eventStack.replaceChildren(...model.events.map(([name,value,kind])=>{
        const row=document.createElement('div');row.className='event '+kind;
        const icon=document.createElement('i'),span=document.createElement('span'),code=document.createElement('code');
        span.textContent=name;code.textContent=value;row.append(icon,span,code);return row;
      }));
      ['evidence-state','evidence-main','evidence-description'].forEach((id,i)=>document.getElementById(id).textContent=model.receipt[i]);
      run.disabled=['plan','parallel','checking','resuming'].includes(phase);approve.disabled=phase!=='waiting';
    };
    function chain(list,index=0){if(index>=list.length)return;setPhase(list[index]);if(index<list.length-1)timer=window.setTimeout(()=>chain(list,index+1),index===0?620:800)}
    run.addEventListener('click',()=>{clearTimeout(timer);chain(['plan','parallel','checking','waiting'])});
    approve.addEventListener('click',()=>{if(demo.dataset.phase!=='waiting')return;clearTimeout(timer);chain(['resuming','complete'])});
    reset.addEventListener('click',()=>{clearTimeout(timer);setPhase('idle')});
    demo.dataset.interactive='on';setPhase('waiting');
    // Measure the real responsive DOM instead of relying on hand-drawn paths.
    const graph=demo.querySelector('.graph'),svg=graph.querySelector('.graph-lines');
    function routeGraph(){
      if(!svg||!graph.clientWidth)return;
      const b=graph.getBoundingClientRect();svg.setAttribute('viewBox','0 0 '+b.width+' '+b.height);
      const nodes=Object.fromEntries(nodeIds.map(id=>{const r=graph.querySelector('[data-node="'+id+'"]').getBoundingClientRect();return [id,{l:r.left-b.left,r:r.right-b.left,y:r.top-b.top+r.height/2}]}));
      const branch=(a,b)=>{const x=(a.r+b.l)/2;return 'M'+a.r+' '+a.y+'H'+x+'V'+b.y+'H'+b.l};
      svg.querySelector('.path-first').setAttribute('d',branch(nodes.plan,nodes.backend)+' '+branch(nodes.plan,nodes.docs));
      svg.querySelector('.path-join').setAttribute('d',branch(nodes.backend,nodes.approval)+' '+branch(nodes.docs,nodes.approval));
      svg.querySelector('.path-last').setAttribute('d',branch(nodes.approval,nodes.proof));
    }
    if('ResizeObserver' in window)new ResizeObserver(routeGraph).observe(graph);
    window.addEventListener('load',routeGraph,{once:true});routeGraph();

  }
  document.querySelectorAll('[data-copy]').forEach(button=>button.addEventListener('click',async()=>{
    const element=document.getElementById(button.dataset.copy),feedback=document.getElementById('copy-feedback');
    if(!element)return;
    try{if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');await navigator.clipboard.writeText(element.innerText);feedback.textContent='Commands copied.';button.textContent='Copied';setTimeout(()=>{button.textContent='Copy';feedback.textContent=''},1800)}
    catch{const range=document.createRange();range.selectNodeContents(element);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);feedback.textContent='Commands selected. Press Ctrl+C or Cmd+C to copy.'}
  }));
})();
