import { describe, expect, it } from 'vitest';
import { PILOT_RATE_CARD, quote } from '@kanova/pricing';
import {
  buildOutputSchema,
  catalogueFromRateCard,
  normaliseResult,
  toSurfaceItems,
  type VisionResult,
  type VisionSurface,
} from './schema.ts';

const catalogue = catalogueFromRateCard(PILOT_RATE_CARD);

const panes = (overrides: Partial<VisionSurface> = {}): VisionSurface => ({
  type: 'window',
  description: 'lounge windows',
  area_m2: 6,
  area_low_m2: 4,
  area_high_m2: 8,
  unit_count: 4,
  unit_count_low: 4,
  unit_count_high: 6,
  soiling: 'moderate',
  height: 'ground',
  access: 'easy',
  confidence: 0.7,
  scale_cues: 'door frame',
  ...overrides,
});

const driveway = (overrides: Partial<VisionSurface> = {}): VisionSurface =>
  panes({
    type: 'paving',
    description: 'driveway',
    area_m2: 30,
    area_low_m2: 24,
    area_high_m2: 38,
    unit_count: 0,
    unit_count_low: 0,
    unit_count_high: 0,
    ...overrides,
  });

const result = (surfaces: VisionSurface[]): VisionResult => ({ surfaces, reference_object_found: false, notes: '' });

describe('catalogueFromRateCard', () => {
  it('marks per-unit and two-sided services', () => {
    expect(catalogue.find((c) => c.type === 'window')).toMatchObject({
      unitName: 'panel',
      countingRule: expect.stringContaining('16 panels'),
      twoSided: true,
    });
    const paving = catalogue.find((c) => c.type === 'paving');
    expect(paving).toMatchObject({ twoSided: false });
    expect(paving).not.toHaveProperty('unitName');
  });
});

describe('buildOutputSchema', () => {
  it('limits surface types to the rate card', () => {
    const schema = buildOutputSchema(['window', 'paving']);
    expect(schema.properties.surfaces.items.properties.type.enum).toEqual(['window', 'paving']);
  });
});

describe('normaliseResult', () => {
  it('drops unknown types and non-positive areas', () => {
    const r = normaliseResult(result([panes({ type: 'roof' }), panes({ area_m2: 0 }), panes()]), catalogue);
    expect(r.surfaces).toHaveLength(1);
  });

  it('drops per-unit surfaces with no count and says so in notes', () => {
    const r = normaliseResult(result([panes({ unit_count: 0 }), driveway()]), catalogue);
    expect(r.surfaces.map((s) => s.type)).toEqual(['paving']);
    expect(r.notes).toMatch(/lounge windows \(no panel count\)/);
  });

  it('fixes ranges that do not contain the estimate', () => {
    const [s] = normaliseResult(
      result([panes({ area_m2: 6, area_low_m2: 7, area_high_m2: 5, unit_count: 5, unit_count_low: 0, unit_count_high: 3 })]),
      catalogue,
    ).surfaces;
    expect([s!.area_low_m2, s!.area_m2, s!.area_high_m2]).toEqual([6, 6, 6]);
    expect([s!.unit_count_low, s!.unit_count, s!.unit_count_high]).toEqual([1, 5, 5]);
  });

  it('clamps confidence to 0–1', () => {
    const r = normaliseResult(result([panes({ confidence: 1.4 }), panes({ confidence: -0.2 })]), catalogue);
    expect(r.surfaces.map((s) => s.confidence)).toEqual([1, 0]);
  });
});

describe('toSurfaceItems', () => {
  it('passes counts and applies sides to glass only', () => {
    const items = toSurfaceItems(result([panes(), driveway()]), catalogue, { sides: 2 });
    expect(items[0]).toMatchObject({ type: 'window', unitCount: 4, unitRange: [4, 6], sides: 2 });
    expect(items[1]).not.toHaveProperty('sides');
    expect(items[1]).not.toHaveProperty('unitCount');
  });

  it('produces input the pilot price list accepts', () => {
    const q = quote({ surfaces: toSurfaceItems(result([panes(), driveway()]), catalogue, { sides: 2 }) }, PILOT_RATE_CARD);
    // 4 panels × 2 sides × $7 + 30 m² × $5
    expect(q.priceExTax.expected).toBe(56 + 150);
    expect(q.priceExTax.high).toBe(6 * 2 * 7 + 38 * 5);
  });
});
