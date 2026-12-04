import type { QuotaPaceStatus, QuotaWindow } from '../../protocol/index.ts';

const minute = 60_000;
export const clampPercent = (percent: number) => Math.max(0, Math.min(100, percent));

export function describeReset(resetAt: number, now: number): string {
  const remaining = resetAt - now;
  if (remaining <= 0) return 'Resets now';
  const minutes = Math.ceil(remaining / minute);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes % 1440 / 60);
  return 'Resets in ' + (days ? days + 'd' + (hours ? ' ' + hours + 'h' : '') :
    hours ? hours + 'h' + (minutes % 60 ? ' ' + minutes % 60 + 'm' : '') : minutes + 'm');
}

export function computeWindowPace(usedPercent: number, windowMinutes: number, resetAt: number, now: number):
  { pacePercent: number; paceStatus: QuotaPaceStatus; resetDescription: string } | undefined {
  const duration = windowMinutes * minute;
  if (![usedPercent, duration, resetAt, now].every(Number.isFinite) || duration <= 0) return;
  const remaining = resetAt - now;
  const elapsed = duration - remaining;
  const pacePercent = clampPercent(elapsed / duration * 100);
  const used = clampPercent(usedPercent);
  const delta = used - pacePercent;
  const deficit = remaining > 0 && (used === 100 || elapsed > 0 && used > pacePercent);
  const paceStatus = deficit ? 'deficit' : delta > 5 ? 'ahead' : delta < -5 ? 'behind' : 'on_track';
  return {pacePercent, paceStatus, resetDescription: describeReset(resetAt, now)};
}

export function projectedWindowExhaustion(window: QuotaWindow, now: number): number | undefined {
  if (window.paceStatus !== 'deficit' || window.resetAt === undefined || window.windowMinutes === undefined) return;
  const elapsed = window.windowMinutes * minute - (window.resetAt - now);
  const projected = Math.round(now + (window.usedPercent >= 100 ? 0 : elapsed * (100 - window.usedPercent) / window.usedPercent));
  if (Number.isSafeInteger(projected) && projected >= now && projected < window.resetAt) return projected;
}

export function quotaWindow(options: {
  label: string; usedPercent?: number | undefined; resetAt?: number | undefined; minutes?: number | undefined; modelId?: string | undefined;
  source: QuotaWindow['source']; now: number; kind?: QuotaWindow['window'];
}): QuotaWindow[] {
  const {usedPercent: used, resetAt, minutes, modelId, source, label, now, kind} = options;
  if (used === undefined || !Number.isFinite(used)) return [];
  const usedPercent = clampPercent(used);
  const window = kind ?? (minutes === 300 ? '5h' : minutes === 1440 ? '24h' : minutes === 10080 ? '7d' : minutes === 43200 ? '30d' : 'custom');
  const pace = resetAt === undefined ? {} : minutes ? computeWindowPace(usedPercent, minutes, resetAt, now) :
    {resetDescription: describeReset(resetAt, now)};
  return [{window, label, source, usedPercent, ...(resetAt === undefined ? {} : {resetAt}), windowMinutes: minutes, modelId, ...pace}];
}
