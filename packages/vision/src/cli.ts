// Usage (from repo root): npm run estimate -- [--both-sides] [--callout=30] [--minimum=100] [--card=default] photo1.jpg [...]
import Anthropic from '@anthropic-ai/sdk';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_AU_RATE_CARD, PILOT_RATE_CARD, quote, type Band } from '@kanova/pricing';
import { EstimateError } from './core.ts';
import { estimateSurfaces } from './estimate.ts';
import { catalogueFromRateCard, toSurfaceItems } from './schema.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
try {
  process.loadEnvFile(path.join(repoRoot, '.env'));
} catch {
  // No .env — rely on the environment.
}

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const USAGE = 'Usage: npm run estimate -- [--both-sides] [--callout=30] [--minimum=100] [--card=default] <photo> [more photos]';
const files = args.filter((a) => !a.startsWith('--'));
if (files.length === 0) {
  console.error(USAGE);
  process.exit(1);
}

/** Reads a `--name=<number>` flag, e.g. --callout=30. */
function numberFlag(name: string): number | undefined {
  const raw = args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (!(n >= 0)) {
    console.error(`--${name} must be a number >= 0`);
    process.exit(1);
  }
  return n;
}

const baseCard = flags.has('--card=default') ? DEFAULT_AU_RATE_CARD : PILOT_RATE_CARD;
const cardName = baseCard === PILOT_RATE_CARD ? 'pilot price list' : 'default AU hourly card, placeholder rates';
const card = {
  ...baseCard,
  callOutFee: numberFlag('callout') ?? baseCard.callOutFee,
  minimumCharge: numberFlag('minimum') ?? baseCard.minimumCharge,
};
const sides = flags.has('--both-sides') ? 2 : 1;
const catalogue = catalogueFromRateCard(card);

const money = new Intl.NumberFormat('en-AU', { style: 'currency', currency: card.currency });
const num = (n: number) => String(Math.round(n * 10) / 10);
const range = (b: Band, fmt: (n: number) => string) =>
  b.low === b.high ? fmt(b.expected) : `${fmt(b.expected)}  (${fmt(b.low)} – ${fmt(b.high)})`;

// npm runs scripts from the package folder; INIT_CWD is where the user typed the command.
const baseDir = process.env.INIT_CWD ?? process.cwd();

try {
  const photos = await Promise.all(files.map((f) => readFile(path.resolve(baseDir, f))));
  console.log(`Estimating ${photos.length} photo(s)...\n`);

  const result = await estimateSurfaces(photos, { catalogue, model: process.env.ESTIMATOR_MODEL });

  if (result.surfaces.length === 0) {
    console.log('No priceable surfaces found.');
    if (result.notes) console.log(`Notes: ${result.notes}`);
    process.exit(0);
  }

  for (const s of result.surfaces) {
    const count = s.unit_count > 0 ? `${s.unit_count} units (${s.unit_count_low}–${s.unit_count_high}), ` : '';
    console.log(`• ${s.type} — ${s.description}`);
    console.log(`  ${count}${s.area_m2} m² (${s.area_low_m2}–${s.area_high_m2}), ${s.soiling} soiling, ${s.height}, ${s.access} access`);
    console.log(`  confidence ${Math.round(s.confidence * 100)}% · scale: ${s.scale_cues}`);
  }
  console.log(`\nReference object found: ${result.reference_object_found ? 'yes' : 'no'}`);
  if (result.notes) console.log(`Notes: ${result.notes}`);

  const q = quote({ surfaces: toSurfaceItems(result, catalogue, { sides }) }, card);
  console.log(`\nQuote (${cardName}, ${sides === 2 ? 'both sides' : 'one side'} of glass)`);
  for (const l of q.lines) {
    const price = l.pricing === 'hourly' ? l.labourCost : l.fixedPrice;
    console.log(`  ${l.type.padEnd(14)} ${range(l.quantity, num)} ${l.unit}  →  ${range(price, money.format)}`);
  }
  if (q.callOutFee > 0) console.log(`  ${'call-out fee'.padEnd(14)} ${money.format(q.callOutFee)}`);
  if (q.totalHours.expected > 0) console.log(`  Est. hours:    ${range(q.totalHours, (n) => n.toFixed(1))}`);
  console.log(`  Ex GST:        ${range(q.priceExTax, money.format)}`);
  console.log(`  Total:         ${range(q.total, money.format)}${q.minimumChargeApplied ? '  [minimum charge]' : ''}`);
} catch (err) {
  if (err instanceof Anthropic.AuthenticationError) {
    console.error('API key rejected. Check ANTHROPIC_API_KEY in the .env file at the repo root.');
  } else if (err instanceof Anthropic.RateLimitError) {
    console.error('Rate limited by the API — wait a moment and retry.');
  } else if (err instanceof Anthropic.APIError) {
    console.error(`API error ${err.status}: ${err.message}`);
  } else if (err instanceof EstimateError) {
    console.error(err.message);
  } else {
    throw err;
  }
  process.exit(1);
}
