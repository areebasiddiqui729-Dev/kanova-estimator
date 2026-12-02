import type { Band } from '@kanova/pricing';

export function money(n: number): string {
  const [whole, cents] = n.toFixed(2).split('.');
  return `$${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

/** "$70.00" when exact, "$70.00 ($56.00 – $98.00)" when uncertain. */
export function moneyRange(b: Band): string {
  return b.low === b.high ? money(b.expected) : `${money(b.expected)} (${money(b.low)} – ${money(b.high)})`;
}

export function hours(n: number): string {
  if (n < 1) return `${Math.round(n * 60)} min`;
  return `${(Math.round(n * 10) / 10).toString()} h`;
}

/** "glass_door" → "Glass door" */
export function typeName(type: string): string {
  const s = type.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
