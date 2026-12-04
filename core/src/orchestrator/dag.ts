import { WorkflowDefinitionSchema } from '../protocol/schemas.ts';
import type { AgentProfile, ArtifactKind, NodeDeletionPlan, ValidationCode, ValidationIssue, ValidationReport, WorkflowDefinition, WorkflowNode } from '../protocol/index.ts';

export function writes(node: WorkflowNode): boolean {
  return node.kind === 'agent' || node.kind === 'command' ? node.access === 'write' :
    node.kind === 'loop' && [node.maker,node.checker,node.worker].some(step => step?.access === 'write');
}

function ancestors(nodes: Map<string, WorkflowNode>, start: string): Set<string> {
  const seen = new Set<string>();
  const pending = [...(nodes.get(start)?.needs ?? [])];
  for (const next of pending) {
    if (seen.has(next)) continue;
    seen.add(next);
    pending.push(...(nodes.get(next)?.needs ?? []));
  }
  return seen;
}

function output(node: WorkflowNode | undefined, role?: string): ArtifactKind | undefined {
  if (node?.kind === 'loop') {
    if (role === 'maker' || role === 'checker' || role === 'worker') return node[role]?.output;
    return role === undefined ? (node.maker ?? node.worker)?.output : undefined;
  }
  return role === undefined ? node?.output : undefined;
}

export function validate(definition: unknown, profiles?: ReadonlyMap<string, AgentProfile>): ValidationReport {
  const parsed = WorkflowDefinitionSchema.safeParse(definition);
  if (!parsed.success) return { valid: false, topoOrder: [], issues: parsed.error.issues.map(issue => ({
    code: 'E_SCHEMA', severity: 'error', message: issue.message, field: issue.path.join('.'), cyclePath: [],
  })) };
  const def = definition as WorkflowDefinition;
  const issues: ValidationIssue[] = [];
  const add = (code: ValidationCode, message: string, nodeId?: string, field?: string, cyclePath: string[] = []) =>
    issues.push({ code, message, severity: code.startsWith('W_') ? 'warning' : 'error', ...(nodeId ? { nodeId } : {}), ...(field ? { field } : {}), cyclePath });
  const nodes = new Map<string, WorkflowNode>();
  const ids = new Set<string>();
  for (const node of def.nodes) {
    if(!/^[a-z][a-z0-9_]{0,47}$/.test(node.id))add('E_SCHEMA','Invalid node id',node.id,'id');
    if(node.lane!==undefined&&!/^[a-z][a-z0-9_-]{0,47}$/.test(node.lane))add('E_SCHEMA','Invalid lane id',node.id,'lane');
    nodes.set(node.id,node);
    for (const key of [node.id,...(node.kind === 'loop' ? (['maker','checker','worker'] as const).filter(role => node[role]).map(role => node.id + '.' + role) : [])]) {
      if (ids.has(key)) add('E_DUP_NODE_ID','Duplicate node id ' + key,node.id);
      ids.add(key);
    }
  }
  for (const node of def.nodes) for (const need of node.needs) {
    if (need === node.id) add('E_SELF_DEP','Node depends on itself',node.id);
    else if (!nodes.has(need)) add('E_UNKNOWN_DEP','Unknown dependency ' + need,node.id);
  }
  const sorted = new Set<string>();
  while (sorted.size < nodes.size) {
    const next = def.nodes.find(node => !sorted.has(node.id) && node.needs.filter(key => nodes.has(key) && key !== node.id).every(key => sorted.has(key)));
    if (!next) break;
    sorted.add(next.id);
  }
  if (sorted.size < nodes.size) {
    const visited = new Set<string>();
    const stack: string[] = [];
    function dfs(key: string): string[] | undefined {
      const index = stack.indexOf(key);
      if (index >= 0) return [...stack.slice(index),key];
      if (visited.has(key) || sorted.has(key) || !nodes.has(key)) return;
      visited.add(key);
      stack.push(key);
      for (const dep of nodes.get(key)!.needs) {
        if (dep === key) continue;
        const cycle = dfs(dep);
        if (cycle) return cycle;
      }
      stack.pop();
    }
    for (const key of nodes.keys()) {
      const cycle = dfs(key);
      if (cycle) { add('E_CYCLE','Dependency cycle',key,'needs',cycle); break; }
    }
  }
  if (!def.nodes.some(node => !node.needs.length)) add('E_NO_ENTRY','No entry node');
  for (const key of nodes.keys()) if (!sorted.has(key)) add('E_UNREACHABLE','Node cannot be reached',key);
  const byAncestor = new Map(def.nodes.map(node => [node.id, ancestors(nodes,node.id)]));
  const source = (from: string) => nodes.has(from) ? [from,undefined] as const : [from.slice(0,from.lastIndexOf('.')),from.slice(from.lastIndexOf('.')+1)] as const;
  for (const node of def.nodes) {
    const steps = node.kind === 'loop' ? [node.maker,node.checker,node.worker].filter(step => step !== undefined) :
      node.kind === 'debate' ? node.participants : node.kind === 'agent' ? [node] : [];
    for (const step of steps) {
      const binding = def.agents[step.agent];
      const profile = binding && profiles?.get(binding.profile);
      if (!binding || profiles && !profile) add('E_UNKNOWN_AGENT','Unknown agent ' + step.agent,node.id);
      else if (profile && !profile.enabled) add('W_AGENT_DISABLED','Disabled agent ' + step.agent,node.id);
    }
    const anc = byAncestor.get(node.id)!;
    for (const [name,binding] of Object.entries(node.inputs)) {
      const [key,role] = source(binding.from);
      if (binding.from !== '$task' && (key === node.id || !anc.has(key))) add('E_INPUT_NOT_ANCESTOR',binding.from + ' is not an ancestor',node.id,'inputs.'+name+'.from');
      const kind = binding.from === '$task' ? 'task_input' : output(nodes.get(key),role);
      if (!kind || !binding.kinds.includes(kind)) add('E_CONTRACT_MISMATCH','Incompatible output from ' + binding.from,node.id,'inputs.'+name);
    }
    const prompts = node.kind === 'loop' ? [node.maker?.prompt,node.checker?.prompt,node.worker?.prompt] : 'prompt' in node ? [node.prompt] : [];
    for (const prompt of prompts) for (const match of (prompt ?? '').matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)) {
      const name = match[1]!;
      const allowed = ['task.title','task.prompt','workspace.path','node.id'].includes(name) ||
        name.startsWith('inputs.') && Object.hasOwn(node.inputs,name.slice(7)) ||
        node.kind === 'loop' && ['loop.iteration','loop.maxIterations','loop.previousIssues','loop.previousArtifact','loop.makerArtifact'].includes(name);
      if (!allowed) add('E_SCHEMA','Unknown placeholder ' + name,node.id,'prompt');
    }
    if (node.kind === 'loop' && (node.maxIterations < 1 || node.maxIterations > 10 ||
      (node.loopType === 'maker_checker' ? node.worker || node.maker?.output !== 'patch_checkpoint' || node.checker?.output !== 'review_verdict' :
        node.maker || node.checker || !node.worker || !['test_polish_report','experiment_run'].includes(node.worker.output)))) add('E_LOOP_CONFIG','Invalid loop steps or iteration budget',node.id);
    const checkpointSteps=node.kind==='loop' ? [node.maker,node.checker,node.worker] : node.kind==='agent' ? [node]:[];
    for (const step of checkpointSteps) {
      if (!step) continue;
      const outputReason=node.kind==='loop' ? 'loop_iteration':'node_succeeded';
      const required=step.output==='patch_checkpoint' ? ['lock_transfer',outputReason] as const :
        step.output==='test_polish_report' ? [outputReason] as const : [];
      if (required.length && (step.access!=='write' || required.some(reason=>!def.policy.checkpointOn.includes(reason)))) {
        add('E_CONTRACT_MISMATCH','Output '+step.output+' requires write access and checkpoint reasons '+required.join(', '),node.id,'policy.checkpointOn');
      }
      if (step.tools.includes('quorum_run_experiment') && !def.policy.checkpointOn.includes('lock_transfer')) {
        add('E_CONTRACT_MISMATCH','Experiments require a lock_transfer checkpoint',node.id,'policy.checkpointOn');
      }
    }
    if (node.kind === 'debate' && (node.participants.length < 2 || node.participants.some(step => !node.inputs[step.planInput]))) add('E_SCHEMA','Debate needs two or more bound plans',node.id);
    for (const dep of node.needs) if (node.needs.some(other => other !== dep && byAncestor.get(other)?.has(dep))) add('W_REDUNDANT_EDGE','Dependency is already transitive: ' + dep,node.id);
  }
  const writers = def.nodes.filter(writes);
  for (const [index,a] of writers.entries()) for (const b of writers.slice(index + 1)) {
    if (def.mode === 'parallel_worktree' && (a.lane ?? 'main') !== (b.lane ?? 'main')) continue;
    if (!byAncestor.get(a.id)?.has(b.id) && !byAncestor.get(b.id)?.has(a.id)) add('E_WRITE_CONCURRENCY','Unordered writers ' + a.id + ' and ' + b.id,b.id);
  }
  if (def.mode === 'single' && (def.nodes.length !== 1 || def.nodes[0]?.kind !== 'agent' || def.nodes[0].needs.length) ||
      def.mode !== 'parallel_worktree' && def.nodes.some(node => node.lane !== undefined)) add('E_MODE_SHAPE','Invalid execution mode shape');
  const dependencies = new Set(def.nodes.flatMap(node => node.needs));
  if (def.nodes.filter(node => !dependencies.has(node.id)).length > 1) add('W_MULTIPLE_SINKS','Workflow has multiple sinks');
  for (const node of def.nodes) if (dependencies.has(node.id) && !def.nodes.some(next => Object.values(next.inputs).some(binding => binding.from === node.id || binding.from.startsWith(node.id + '.')))) add('W_UNUSED_OUTPUT','Unused output',node.id);
  const valid = !issues.some(issue => issue.severity === 'error');
  return { valid, issues, topoOrder: valid ? [...sorted] : [] };
}

export function planDeletion(definition: WorkflowDefinition, nodeId: string, rewire: 'suggested' | 'none', profiles?: ReadonlyMap<string, AgentProfile>) {
  const def = structuredClone(definition);
  const plan: NodeDeletionPlan = { workflowId: def.id,nodeId,dryRun:true,applied:false,removedEdges:[],suggestedEdges:[],inputRebinds:[],unsatisfiedInputs:[],collapsedLoops:[],revision:0,validation:{valid:false,issues:[],topoOrder:[]} };
  const original = new Map(def.nodes.map(node => [node.id,node]));
  const [base,role] = nodeId.split('.');
  const parent = original.get(base ?? '');
  const collapse = parent?.kind === 'loop' && role === 'checker' && parent.checker && parent.maker;
  if (parent?.kind==='loop' && parent.loopType==='self_refine' && role==='worker' && parent.worker) {
    plan.validation.issues.push({code:'E_LOOP_CONFIG',severity:'error',nodeId,field:'worker',cyclePath:[],
      message:'A self-refine loop requires its worker. Delete the whole loop explicitly to remove it.'});
    return {definition:def,plan,blocked:true};
  }
  const removed = original.get(nodeId);
  if (!removed && !collapse) return undefined;
  if (collapse && parent?.kind === 'loop') {
    const { loopType,maxIterations,onExhausted,stagnationWindow,maker,checker,worker,exit,...common } = parent;
    const prompt = collapse.prompt.replace(/\{\{\s*loop\.(\w+)\s*\}\}/g,(_match,key:string) =>
      key === 'iteration' || key === 'maxIterations' ? '1' : key === 'previousIssues' ? '[]' : 'null');
    def.nodes = def.nodes.map(node => node.id === parent.id ? { ...common,...collapse,prompt,kind:'agent',role:'maker' } : node);
    plan.collapsedLoops.push(parent.id);
  }
  const rank = (key: string) => definition.nodes.findIndex(node => node.id === key);
  const ordered = (keys: string[]) => [...keys].sort((a,b) => rank(a)-rank(b));
  const upstream = ordered((removed ?? parent)!.needs);
  const candidates = [...upstream];
  const visited = new Set(candidates);
  for (const key of candidates) for (const need of ordered(original.get(key)?.needs ?? [])) if (!visited.has(need)) { visited.add(need); candidates.push(need); }
  candidates.push('$task');
  if (removed) {
    def.nodes = def.nodes.filter(node => node.id !== removed.id);
    if (def.ui) delete def.ui.positions[removed.id];
    plan.removedEdges.push(...upstream.map(from => ({ from,to:removed.id })));
  }
  const current = new Map(def.nodes.map(node => [node.id,node]));
  function edge(node: WorkflowNode, from: string) {
    if (from === '$task' || ancestors(current,node.id).has(from)) return;
    node.needs.push(from);
    plan.suggestedEdges.push({ from,to:node.id });
  }
  for (const node of def.nodes) if (removed && node.needs.includes(removed.id)) {
    node.needs = node.needs.filter(need => need !== removed.id);
    plan.removedEdges.push({ from:removed.id,to:node.id });
    if (rewire === 'suggested') for (const from of upstream) edge(node,from);
  }
  for (const node of def.nodes) for (const [input,binding] of Object.entries(node.inputs)) {
    if (!(binding.from === nodeId || removed && (binding.from === removed.id || binding.from.startsWith(removed.id+'.')))) continue;
    const replacement = rewire === 'suggested' && !(collapse && binding.optional) ? candidates.find(candidate => {
      const kind = candidate === '$task' ? 'task_input' : output(original.get(candidate));
      return kind && binding.kinds.includes(kind);
    }) : undefined;
    if (replacement) {
      plan.inputRebinds.push({ nodeId:node.id,input,fromBefore:binding.from,fromAfter:replacement });
      binding.from = replacement;
      edge(node,replacement);
    } else if (binding.optional) {
      delete node.inputs[input];
      const strip = (prompt: string) => prompt.replace(/\{\{\s*([^{}]+?)\s*\}\}/g,(match,key:string)=>key==='inputs.'+input ? 'null' : match);
      if ('prompt' in node) node.prompt=strip(node.prompt);
      if (node.kind==='loop') for (const step of [node.maker,node.checker,node.worker]) if (step) step.prompt=strip(step.prompt);
    }
    else plan.unsatisfiedInputs.push({ nodeId:node.id,input,acceptedKinds:binding.kinds });
  }
  plan.validation = validate(def,profiles);
  return { definition:def,plan };
}
