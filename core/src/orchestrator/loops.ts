import type { LoopNode, ReviewIssue, ReviewVerdict, Scores, TestPolishReport, VerifyResult } from '../protocol/index.ts';
import { canonical, digest } from '../store/repo.ts';

export function fingerprint(issue: Omit<ReviewIssue,'fingerprint'>): string {
  return digest(issue.category.toLowerCase()+'|'+(issue.file ?? '')+'|'+issue.title.toLowerCase().replace(/\d/g,'').replace(/\s+/g,' ').trim()).slice(0,16);
}

export function normalizeVerdict(verdict: ReviewVerdict, loop?: LoopNode, checks: VerifyResult[] = []): ReviewVerdict {
  const issues=verdict.issues.map(issue=>({...issue,fingerprint:fingerprint(issue)}));
  const blocking=loop?.exit.blockingSeverities ?? ['critical','major'];
  const needsChanges=verdict.decision==='approve' && (issues.some(issue=>issue.status==='open' && blocking.includes(issue.severity)) ||
    loop?.exit.requireVerifyPass!==false && checks.some(check=>check.required && !check.passed) || loop?.checker?.access==='write');
  return {...verdict,issues,decision:needsChanges ? 'request_changes' : verdict.decision};
}

export function polishReport(body: TestPolishReport,loop: LoopNode,checks: VerifyResult[],checkpointId: string): TestPolishReport {
  const thresholds: Scores={functional:0,aesthetic:0,interaction:0,...loop.exit.minScores};
  const passed=(loop.exit.requireVerifyPass===false || checks.every(check=>!check.required || check.passed)) &&
    (Object.keys(thresholds) as (keyof Scores)[]).every(key=>body.scores[key]>=thresholds[key]);
  return {...body,thresholds,checks,checkpointId,passed};
}

export class LoopProgress {
  #previous: string[][] = [];
  #scores: Scores[] = [];
  #window: number;
  constructor(window: number) { this.#window=window; }

  review(verdict: ReviewVerdict,blocking: string[]): boolean {
    const current=[...new Set(verdict.issues.filter(issue=>issue.status==='open' && blocking.includes(issue.severity)).map(issue=>issue.fingerprint))].sort();
    const preceding=this.#previous.at(-1), earlier=this.#previous.at(-2);
    this.#previous.push(current);
    return this.#window>=2 && current.length>0 && (canonical(preceding)===canonical(current) || !!earlier?.length && earlier.every(issue=>current.includes(issue)));
  }

  polish(report: TestPolishReport): boolean {
    const current=report.checks.filter(check=>check.required && !check.passed).map(check=>check.name).sort();
    this.#previous.push(current); this.#scores.push(report.scores);
    if (this.#window===0 || this.#previous.length<this.#window || this.#window===1) return false;
    const previous=this.#previous.slice(-this.#window), scores=this.#scores.slice(-this.#window);
    return previous.every(item=>canonical(item)===canonical(current)) && scores.every(item=>canonical(item)===canonical(report.scores));
  }
}
