import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validate,planDeletion } from '../src/orchestrator/dag.ts';
import { parseWorkflow } from '../src/orchestrator/templates.ts';
import { profiles } from '../src/gateway/accounts.ts';
import { agent,workflow } from './fixture.ts';

const registry=new Map(profiles.map(profile=>[profile.id,profile]));
function builtin(name='default-six-agent') {
  return parseWorkflow({yaml:readFileSync(new URL('../../workflows/'+name+'.yaml',import.meta.url),'utf8')});
}

test('both YAML workflows validate in stable declaration order',()=>{
  for(const name of ['default-six-agent','research-experiment']){
    const def=builtin(name),report=validate(def,registry);
    assert.equal(report.valid,true,JSON.stringify(report.issues));
    assert.deepEqual(report.topoOrder,def.nodes.map(node=>node.id));
  }
});

test('cycle, unordered writers, unknown aliases and input contract errors',()=>{
  const a=agent('a','write',['b']),b=agent('b','write',['a']),c=agent('c');
  c.agent='missing';c.inputs.invalid={from:'a',kinds:['plan']};
  const report=validate(workflow('cycle','serial_shared',[a,b,c]),registry);
  const codes=report.issues.map(issue=>issue.code);
  for(const code of ['E_CYCLE','E_UNREACHABLE','E_WRITE_CONCURRENCY','E_UNKNOWN_AGENT','E_INPUT_NOT_ANCESTOR','E_CONTRACT_MISMATCH']) assert.ok(codes.includes(code as never));
  assert.deepEqual(report.issues.find(issue=>issue.code==='E_CYCLE')?.cyclePath,['a','b','a']);
  assert.deepEqual(report.topoOrder,[]);
});

test('all deletion examples rewire deterministically and traverse descendant bindings',()=>{
  const def=builtin();
  const sink=planDeletion(def,'final_acceptance','suggested',registry)!;
  assert.equal(sink.plan.validation.valid,true);
  assert.deepEqual(sink.plan.suggestedEdges,[]);
  const collapse=planDeletion(def,'code_review_loop.checker','suggested',registry)!;
  assert.equal(collapse.plan.validation.valid,true);
  assert.deepEqual(collapse.plan.collapsedLoops,['code_review_loop']);
  assert.equal(collapse.definition.nodes.find(node=>node.id==='final_acceptance')?.inputs.review,undefined);
  assert.equal(collapse.definition.nodes.find(node=>node.id==='code_review_loop')?.kind,'agent');
  const plan=planDeletion(def,'plan_review','suggested',registry)!;
  assert.equal(plan.plan.validation.valid,true);
  assert.deepEqual(plan.plan.inputRebinds.map(item=>[item.nodeId,item.fromAfter]),[['code_review_loop','debate'],['test_polish_loop','debate'],['final_acceptance','debate']]);
  const debate=planDeletion(def,'debate','suggested',registry)!;
  assert.equal(debate.plan.validation.valid,true);
  assert.equal(debate.plan.inputRebinds[0]?.fromAfter,'plan_gemini');
  const rejected=planDeletion(def,'plan_review','none',registry)!;
  assert.equal(rejected.plan.validation.valid,false);
  assert.equal(rejected.plan.unsatisfiedInputs.length,3);
  assert.equal(def.nodes.length,7);
});
