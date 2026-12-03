import { z } from 'zod';
import { ArtifactBodiesSchema, PatchCheckpointSchema, ReviewVerdictSchema, ReviewIssueSchema, TestPolishReportSchema } from '../protocol/index.ts';
import type { ArtifactKind } from '../protocol/index.ts';
import { canonical } from '../store/repo.ts';

const agentSchemas: Partial<Record<ArtifactKind,z.ZodType>> = {
  patch_checkpoint:PatchCheckpointSchema.omit({checkpointId:true,sha:true,baseCheckpointId:true,stats:true,files:true,verify:true}),
  test_polish_report:TestPolishReportSchema.omit({passed:true,checks:true,checkpointId:true,thresholds:true}),
  review_verdict:z.strictObject({...ReviewVerdictSchema.shape,issues:z.array(ReviewIssueSchema.omit({fingerprint:true}))}).refine(value=>value.subject!=='plan' || value.decision!=='approve' || value.approvedPlan!==undefined,'An approved plan is required'),
  experiment_run:z.strictObject({runId:z.string()}),
};

function compact(value: unknown): unknown {
  if (typeof value==='string') return value.length>8192 ? value.slice(0,8192)+'…' : value;
  if (Array.isArray(value)) return [...value.slice(0,24).map(compact),...(value.length>24 ? ['…(+'+(value.length-24)+' more)'] : [])];
  if (value && typeof value==='object') return Object.fromEntries(Object.entries(value).map(([key,child])=>[key,compact(child)]));
  return value;
}

function renderValue(value: unknown): string {
  const raw=canonical(value ?? null);
  const text=Buffer.byteLength(raw)>65536 ? canonical(compact(value)) : raw;
  return '\n```json\n'+text+'\n```\n';
}

export function renderPrompt(template: string,context: { task:{title:string;prompt:string}; inputs:Record<string,unknown>; workspace:{path:string}; node:{id:string}; loop?:Record<string,unknown> }): string {
  return template.replace(/\{\{\s*([^{}]+?)\s*\}\}/g,(_match,path: string) => {
    const [root,key]=path.split('.');
    const record=context[root as keyof typeof context] as Record<string,unknown> | undefined;
    const value=key && record && Object.hasOwn(record,key) ? record[key] : undefined;
    return root==='inputs' || root==='loop' && typeof value!=='number' ? renderValue(value) : String(value ?? '');
  });
}

export function outputSchema(kind: ArtifactKind): object {
  return z.toJSONSchema(agentSchemas[kind] ?? ArtifactBodiesSchema.shape[kind],{unrepresentable:'any'});
}

export function parseArtifact(kind: ArtifactKind,text: string,structured?: unknown) {
  let candidate=structured;
  if (candidate===undefined) {
    const matches=[...text.matchAll(/<quorum-artifact kind="([^"]+)">([\s\S]*?)<\/quorum-artifact>/g)].filter(match=>match[1]===kind);
    try { candidate=JSON.parse(matches.at(-1)?.[2] ?? text.trim()); }
    catch {
      if (kind==='text') candidate={text};
      else return {success:false,error:{message:'Missing or malformed '+kind+' artifact'}} as const;
    }
  }
  return (agentSchemas[kind] ?? ArtifactBodiesSchema.shape[kind]).safeParse(candidate);
}

export function artifactInstruction(kind: ArtifactKind) {
  return 'End your reply with exactly one block: <quorum-artifact kind="'+kind+'">{JSON}</quorum-artifact>';
}
