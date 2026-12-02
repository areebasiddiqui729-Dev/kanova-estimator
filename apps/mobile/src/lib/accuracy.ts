// How close the AI's estimates were to what was measured on site, and how long jobs really took
// compared with the estimate. Both come from the business's own saved quotes.
import type { RateCard } from '@kanova/pricing';
import type { DraftSurface } from './draft';
import type { QuoteRow } from './quotes';

export interface SurfaceCheck {
  kind: 'area' | 'count';
  ai: number;
  measured: number;
  /** Signed: +20 means the AI said 20% more than measured. */
  errorPct: number;
  /** The measured value fell inside the AI's low–high range. */
  withinRange: boolean;
}

/** Compares one surface's AI estimate with its measured value; null if either is missing. */
export function checkSurface(s: DraftSurface): SurfaceCheck | null {
  const ai = s.ai;
  const m = s.measured;
  if (!ai || !m) return null;
  if (m.unitCount && ai.unitCount) {
    const [lo, hi] = ai.unitRange ?? [ai.unitCount, ai.unitCount];
    return {
      kind: 'count',
      ai: ai.unitCount,
      measured: m.unitCount,
      errorPct: Math.round(((ai.unitCount - m.unitCount) / m.unitCount) * 100),
      withinRange: m.unitCount >= lo && m.unitCount <= hi,
    };
  }
  if (m.areaM2 && ai.areaM2) {
    const [lo, hi] = ai.areaRangeM2;
    return {
      kind: 'area',
      ai: ai.areaM2,
      measured: m.areaM2,
      errorPct: Math.round(((ai.areaM2 - m.areaM2) / m.areaM2) * 100),
      withinRange: m.areaM2 >= lo && m.areaM2 <= hi,
    };
  }
  return null;
}

export interface AccuracySummary {
  checked: number;
  /** Median of the absolute % error. */
  medianErrorPct: number;
  /** Share of measured values inside the AI's range, 0–100. */
  withinRangePct: number;
  area: number;
  count: number;
}

export function accuracySummary(quotes: QuoteRow[]): AccuracySummary | null {
  const checks = quotes.flatMap((q) => q.surfaces.map(checkSurface)).filter((c): c is SurfaceCheck => c !== null);
  if (checks.length === 0) return null;
  const abs = checks.map((c) => Math.abs(c.errorPct)).sort((a, b) => a - b);
  const mid = Math.floor(abs.length / 2);
  const median = abs.length % 2 ? abs[mid]! : Math.round((abs[mid - 1]! + abs[mid]!) / 2);
  return {
    checked: checks.length,
    medianErrorPct: median,
    withinRangePct: Math.round((checks.filter((c) => c.withinRange).length / checks.length) * 100),
    area: checks.filter((c) => c.kind === 'area').length,
    count: checks.filter((c) => c.kind === 'count').length,
  };
}

export interface TimeCalibration {
  jobs: number;
  estimatedHours: number;
  actualHours: number;
  /** actual ÷ estimated: 1.2 means jobs take 20% longer than estimated. */
  ratio: number;
}

/**
 * Over jobs marked done with an actual time and an estimated time, finished after the last calibration
 * (earlier jobs were estimated with the old figures, so counting them again would over-correct).
 */
export function timeCalibration(quotes: QuoteRow[], since?: string): TimeCalibration | null {
  const done = quotes.filter(
    (q) => q.actual_hours && q.completed_at && q.quote.totalHours.expected > 0 && (!since || q.completed_at > since),
  );
  if (done.length === 0) return null;
  const estimatedHours = done.reduce((s, q) => s + q.quote.totalHours.expected, 0);
  const actualHours = done.reduce((s, q) => s + (q.actual_hours ?? 0), 0);
  return { jobs: done.length, estimatedHours, actualHours, ratio: actualHours / estimatedHours };
}

/**
 * Scales every service's time figures so future estimates match the business's real pace.
 * Per-panel and per-m² prices are unchanged; hourly services are priced by time, so theirs change too.
 */
export function applyTimeCalibration(card: RateCard, ratio: number): RateCard {
  const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;
  const services: RateCard['services'] = {};
  for (const [type, s] of Object.entries(card.services)) {
    if (s.pricing === 'per_unit') services[type] = s.minutesPerUnit ? { ...s, minutesPerUnit: round(s.minutesPerUnit * ratio) } : s;
    else services[type] = s.m2PerHour ? { ...s, m2PerHour: round(s.m2PerHour / ratio, 1) } : s;
  }
  return { ...card, services, timeCalibratedAt: new Date().toISOString() };
}
