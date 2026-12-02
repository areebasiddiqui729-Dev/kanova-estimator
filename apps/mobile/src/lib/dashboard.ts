// Figures for the home dashboard, all derived from the business's own saved quotes.
import type { QuoteRow, QuoteStatus } from './quotes';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A sent quote with no answer after this many days is flagged for follow-up. */
export const FOLLOW_UP_DAYS = 7;

function monthStart(d: Date, offset = 0): Date {
  return new Date(d.getFullYear(), d.getMonth() + offset, 1);
}

interface MonthFigures {
  start: Date;
  count: number;
  quoted: number;
  won: number;
  wonCount: number;
  /** Accepted ÷ quotes that were sent or answered; null when none were. */
  winRate: number | null;
}

function figures(quotes: QuoteRow[], start: Date): MonthFigures {
  const end = monthStart(start, 1);
  const month = quotes.filter((q) => {
    const t = new Date(q.created_at);
    return t >= start && t < end;
  });
  const won = month.filter((q) => q.status === 'accepted');
  const decided = month.filter((q) => q.status !== 'draft');
  return {
    start,
    count: month.length,
    quoted: month.reduce((s, q) => s + q.total, 0),
    won: won.reduce((s, q) => s + q.total, 0),
    wonCount: won.length,
    winRate: decided.length ? Math.round((won.length / decided.length) * 100) : null,
  };
}

/** The last `n` calendar months, oldest first; the last entry is this month. */
export function monthlyFigures(quotes: QuoteRow[], n: number, now = new Date()): MonthFigures[] {
  return Array.from({ length: n }, (_, i) => figures(quotes, monthStart(now, i - (n - 1))));
}

/** Percentage change, or null when there is nothing to compare against. */
export function change(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export const STATUS_ORDER: QuoteStatus[] = ['draft', 'sent', 'accepted', 'declined'];

export function pipeline(quotes: QuoteRow[]): Record<QuoteStatus, { count: number; value: number }> {
  const out = Object.fromEntries(STATUS_ORDER.map((s) => [s, { count: 0, value: 0 }])) as Record<
    QuoteStatus,
    { count: number; value: number }
  >;
  for (const q of quotes) {
    out[q.status].count += 1;
    out[q.status].value += q.total;
  }
  return out;
}

export interface AttentionItem {
  quote: QuoteRow;
  reason: string;
}

/** Drafts not yet sent, and sent quotes with no answer after FOLLOW_UP_DAYS, oldest first. */
export function needsAttention(quotes: QuoteRow[], now = new Date()): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const q of quotes) {
    const days = Math.floor((now.getTime() - new Date(q.created_at).getTime()) / DAY_MS);
    if (q.status === 'draft') items.push({ quote: q, reason: days < 1 ? 'Draft, not sent yet' : `Draft for ${days} day${days === 1 ? '' : 's'}, not sent` });
    else if (q.status === 'sent' && days >= FOLLOW_UP_DAYS) items.push({ quote: q, reason: `Sent ${days} days ago, no reply yet` });
  }
  return items.sort((a, b) => a.quote.created_at.localeCompare(b.quote.created_at));
}

/** How often each service type appears on saved quotes, most frequent first. */
export function topServices(quotes: QuoteRow[], limit: number): { type: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const q of quotes) for (const s of q.surfaces ?? []) counts.set(s.type, (counts.get(s.type) ?? 0) + 1);
  return [...counts.entries()]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}
