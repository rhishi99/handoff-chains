// What the runner needs to know about each agent. A new one is an entry here plus the file that runs a session.
import {runAgent} from './agent.js';
import {runAgy} from './agy.js';
import {runCodex} from './codex.js';
import {runCopilot} from './copilot.js';
import {runGemini} from './gemini.js';
import {runOpenCode} from './opencode.js';

// context, output, cost: what a session reports. ownModel: it needs a model name of its own, not a Claude Code one,
// in the form of its pattern if it has one, and defaults to its model if it has one. effortIfSet: the default effort is
// not passed on. ownLogin: its sessions do not get the GH_TOKEN placeholder, which it would prefer over its stored login.
export const PROVIDERS={
  copilot:{run:runCopilot,agent:['copilot'],ext:'.jsonl',context:false,output:false,cost:false,effort:true,effortIfSet:true,ownLogin:true,
    contextNote:' (copilot reports no token counts)',helperRefusal:'helper works with Claude Code only, not with provider copilot',
    ownModel:{model:'auto',list:'',names:'',one:'a copilot',xhigh:true}},
  opencode:{run:runOpenCode,agent:['opencode'],ext:'.jsonl',context:true,output:true,cost:false,effort:true,effortIfSet:true,
    helperRefusal:'helper works with Claude Code only, not with provider opencode',
    ownModel:{list:'; run `opencode models` to list them',names:'; run `opencode models` to list opencode names',one:'an opencode',xhigh:true,
      pattern:/^[\w.-]+\/[\w.:@\/-]+$/}},
  gemini:{run:runGemini,agent:['gemini'],ext:'.jsonl',context:false,output:true,cost:false,effort:false,contextNote:' (gemini reports no context size)',
    helperRefusal:'helper works with Claude Code only, not with provider gemini',
    ownModel:{list:'',names:'',one:'a gemini',xhigh:true}},
  codex:{run:runCodex,agent:['codex'],ext:'.jsonl',context:false,output:true,cost:false,effort:true,contextNote:' (codex reports no context size)',
    helperRefusal:'helper works with Claude Code only, not with provider codex',
    ownModel:{list:'',names:'',one:'a codex',xhigh:true}},
  claude:{run:runAgent,agent:['claude'],ext:'.jsonl',context:true,output:true,cost:true,effort:true,helper:'haiku',
    routes:{ui:{effort:'high'},light:{model:'haiku',effort:'low'}}},
  agy:{run:runAgy,agent:['agy'],ext:'.log',context:false,output:false,cost:false,effort:false,contextNote:' (agy reports no token counts)',
    helperRefusal:'helper works with Claude Code only',
    ownModel:{list:'; run `agy models` to list them',names:'; run `agy models` to list agy names',one:'an agy',xhigh:false}}
};
