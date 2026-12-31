import {scopesOverlap} from './config.js';
import {expandWorkflow,requiredPermissions} from './engine.js';

export function previewPlan(definition){
  const graph=expandWorkflow(definition), completed=new Set(),waves=[];
  while(completed.size<graph.steps.length){
    const ready=graph.steps.filter(s=>!completed.has(s.id)&&s.dependsOn.every(d=>completed.has(d)));
    if(!ready.length)throw Error('No ready nodes; definition is not an acyclic graph');
    const chosen=[];
    for(const step of ready){
      if(chosen.length>=graph.maxParallel)break;
      if(chosen.some(other=>(step.writes||other.writes)&&scopesOverlap(step.scope,other.scope)))continue;
      chosen.push(step);
    }
    for(const s of chosen)completed.add(s.id);
    waves.push(chosen.map(s=>s.id));
  }
  return {
    name:graph.name,steps:graph.steps.map(s=>({
      id:s.id,type:s.type,dependsOn:s.dependsOn,scope:s.scope,writes:s.writes,
      provider:s.provider??null,model:s.model??null,maxAttempts:s.maxAttempts,
      timeoutMs:s.timeoutMs,gates:s.gates?.length??0,operatorApproval:s.type==='approval'
    })),
    maxParallel:graph.maxParallel,budget:graph.budget,permissions:requiredPermissions(graph),waves,
    note:'Static conservative readiness preview, not a promised schedule or execution. Runtime decisions depend on completion, gates, approval, conflicts and remaining budget. No work was executed.'
  };
}
export function planMermaid(plan){
  // IDs originate from the validated graph; use numeric identifiers so qualified
  // IDs never become Mermaid identifiers. Do not include freeform prompts.
  const ids=new Map(plan.steps.map((s,i)=>[s.id,'n'+i]));
  const safe=id=>id.replace(/[^a-z0-9.-]/g,'');
  const lines=['flowchart TD'];
  for(const s of plan.steps)lines.push('  '+ids.get(s.id)+'["'+safe(s.id)+' ('+s.type+')"]');
  for(const s of plan.steps)for(const d of s.dependsOn)lines.push('  '+ids.get(d)+' --> '+ids.get(s.id));
  return lines.join('\n')+'\n';
}
