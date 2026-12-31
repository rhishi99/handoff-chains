import fs from 'node:fs';
import path from 'node:path';
import { parseDocument } from 'yaml';

const ID = /^[a-z][a-z0-9-]{0,63}$/;
const TYPES = new Set(['shell', 'agent', 'mock', 'approval', 'chain']);
const PROVIDERS = new Set(['opencode', 'command', 'mock']);
const rootKeys = new Set(['version','name','maxParallel','budget','steps']);
const stepKeys = new Set(['id','type','dependsOn','scope','timeoutMs','maxAttempts','command','args','provider','model','prompt','workflow','writes','gates','mock']);
const fail = msg => { throw new Error('Invalid workflow: ' + msg); };
const object = (v, label) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail(label + ' must be an object');
  return v;
};
const keys = (v, allowed, label) => { for (const k of Object.keys(v)) if (!allowed.has(k)) fail(label + ': unknown field ' + k); };
const string = (v, label) => { if (typeof v !== 'string' || !v.trim() || v.includes('\0')) fail(label + ' must be a nonempty string'); return v; };
const argv = (v, label) => {
  if (!Array.isArray(v) || v.some(x => typeof x !== 'string' || x.includes('\0'))) fail(label + ' must be an array of strings');
  return v;
};
const integer = (v, label, min, max) => { if (!Number.isSafeInteger(v) || v < min || v > max) fail(label + ' must be an integer from ' + min + ' to ' + max); return v; };

export function scopePath(v) {
  if (v === '**') return '';
  string(v, 'scope path');
  const base = v.replace(/\/\*\*$/, '').replace(/\/$/, '');
  if (!base || base.startsWith('/') || base.includes('\\') || /[:*?\[\]{}]/.test(base) || base.split('/').some(x => !x || x === '.' || x === '..' || x.toLowerCase() === '.git' || x === '.chains')) fail('unsafe scope path ' + v);
  return base;
}
export function scopesOverlap(a, b) {
  return a.some(x => b.some(y => {
    x = scopePath(x); y = scopePath(y);
    return !x || !y || x === y || x.startsWith(y + '/') || y.startsWith(x + '/');
  }));
}
export function pathInScope(file, scope) {
  return scope.some(x => { const prefix = scopePath(x); return !prefix || file === prefix || file.startsWith(prefix + '/'); });
}

export function validateWorkflow(input) {
  object(input, 'root'); keys(input, rootKeys, 'root');
  if (input.version !== 1) fail('version must be 1');
  const name = string(input.name, 'name'); if (!ID.test(name)) fail('name must be a lowercase slug');
  const budget = input.budget ?? {};
  object(budget, 'budget'); keys(budget, new Set(['maxAttempts','timeoutMs']), 'budget');
  const normalized = {
    version: 1, name, maxParallel: integer(input.maxParallel ?? 1,'maxParallel',1,16),
    budget: {maxAttempts: integer(budget.maxAttempts ?? 50,'budget.maxAttempts',1,10000), timeoutMs: integer(budget.timeoutMs ?? 3600000,'budget.timeoutMs',1,86400000)},
    steps: []
  };
  if (!Array.isArray(input.steps) || input.steps.length < 1 || input.steps.length > 1000) fail('steps must have 1 to 1000 items');
  const ids = new Set();
  for (const [i, raw] of input.steps.entries()) {
    object(raw, 'step ' + i); keys(raw,stepKeys,'step ' + i);
    const id = string(raw.id,'step id'); if (!ID.test(id) || ids.has(id)) fail('invalid or duplicate step id ' + id); ids.add(id);
    if (!TYPES.has(raw.type)) fail(id + ': unknown step type');
    const dependsOn = argv(raw.dependsOn ?? [], id + '.dependsOn');
    if (new Set(dependsOn).size !== dependsOn.length) fail(id + ': duplicate dependency');
    const scope = argv(raw.scope ?? ['**'], id + '.scope');
    if (!scope.length) fail(id + ': scope cannot be empty');
    scope.forEach(scopePath);
    if (raw.writes !== undefined && typeof raw.writes !== 'boolean') fail(id + ': writes must be boolean');
    const step = { id, type: raw.type, dependsOn, scope, writes: raw.writes ?? (raw.type === 'shell' || raw.type === 'agent' || raw.type === 'chain'),
      timeoutMs: integer(raw.timeoutMs ?? 120000,id+'.timeoutMs',1,86400000), maxAttempts: integer(raw.maxAttempts ?? 1,id+'.maxAttempts',1,20) };
    if (raw.type === 'shell' || (raw.type === 'agent' && raw.provider === 'command')) {
      step.command = string(raw.command,id+'.command');
      step.args = argv(raw.args ?? [],id+'.args');
    } else if (raw.command !== undefined || raw.args !== undefined) fail(id + ': command/args only allowed with shell or command provider');
    if (raw.type === 'agent') {
      if (!PROVIDERS.has(raw.provider)) fail(id + ': invalid agent provider');
      step.provider = raw.provider;
      step.prompt = string(raw.prompt,id+'.prompt');
      if (raw.provider === 'opencode') {step.model = string(raw.model,id+'.model');if(!/^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(step.model))fail(id+': OpenCode model must be explicit provider/model');}
      else if (raw.model !== undefined) step.model = string(raw.model,id+'.model');
    } else if (raw.provider !== undefined || raw.model !== undefined || raw.prompt !== undefined) fail(id + ': provider/model/prompt only allowed on agent');
    if (raw.type === 'chain') {
      const f = string(raw.workflow,id+'.workflow');
      if (path.isAbsolute(f) || f.includes('\\') || f.split('/').some(x=>x === '..' || !x) || !/\.(yaml|yml|json)$/i.test(f)) fail(id + ': workflow must be a relative YAML/JSON file');
      step.workflow = f;
    } else if (raw.workflow !== undefined) fail(id + ': workflow only allowed on chain');
    if (raw.mock !== undefined) {
      if (raw.type !== 'mock' && raw.provider !== 'mock') fail(id + ': mock configuration only allowed on mock steps');
      object(raw.mock,id+'.mock'); keys(raw.mock,new Set(['failAttempts','delayMs','output']),id+'.mock');
      step.mock = { failAttempts: integer(raw.mock.failAttempts ?? 0,id+'.mock.failAttempts',0,20), delayMs: integer(raw.mock.delayMs ?? 0,id+'.mock.delayMs',0,86400000), output: raw.mock.output ?? 'mock completed' };
      if(typeof step.mock.output !== 'string') fail(id+'.mock.output must be string');
    }
    if (raw.gates !== undefined) {
      if (!Array.isArray(raw.gates) || !['shell','agent','mock'].includes(raw.type)) fail(id + ': invalid gates');
      step.gates = raw.gates.map((g,j)=>{ object(g,id+'.gates'); keys(g,new Set(['command','args']),id+'.gates'); return {command:string(g.command,id+'.gates['+j+'].command'),args:argv(g.args??[],id+'.gates.args')}; });
    } else step.gates = [];
    normalized.steps.push(step);
  }
  const map = new Map(normalized.steps.map(s=>[s.id,s])), visiting = new Set(), done = new Set();
  function visit(id) {
    if (visiting.has(id)) fail('dependency cycle at ' + id);
    if (done.has(id)) return;
    const s = map.get(id); if (!s) fail('unknown dependency ' + id);
    visiting.add(id); s.dependsOn.forEach(visit); visiting.delete(id); done.add(id);
  }
  ids.forEach(visit);
  return normalized;
}

function readWorkflow(file) {
  const input = fs.readFileSync(file,'utf8');
  if (Buffer.byteLength(input) > 1024*1024) fail('definition exceeds 1 MiB');
  const doc = parseDocument(input,{ uniqueKeys: true, strict: true });
  if (doc.errors.length) fail(doc.errors.map(x=>x.message).join('; '));
  // Treat JSON as YAML's JSON-compatible subset and forbid aliases.
  return validateWorkflow(doc.toJS({ maxAliasCount: 0 }));
}
export function loadWorkflow(file) {
  const real = fs.realpathSync(file);
  const root = path.dirname(real);
  function load(p, stack) {
    const resolved = fs.realpathSync(p);
    const relative = path.relative(root,resolved);
    if (relative.startsWith('..'+path.sep) || relative === '..' || path.isAbsolute(relative)) fail('child workflow escapes root');
    if(stack.includes(resolved)) fail('child workflow cycle at '+resolved);
    if(stack.length >= 8) fail('child chain nesting exceeds 8');
    const workflow = readWorkflow(resolved);
    for(const s of workflow.steps) if(s.type==='chain') s.child = load(path.resolve(path.dirname(resolved),s.workflow),[...stack,resolved]);
    return workflow;
  }
  return load(real,[]);
}
