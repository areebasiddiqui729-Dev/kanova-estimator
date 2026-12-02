import { describe, expect, it } from 'vitest';
import { PricingError, quote } from './engine.ts';
import { DEFAULT_AU_RATE_CARD, PILOT_RATE_CARD } from './defaults.ts';
import type { RateCard, SurfaceItem } from './types.ts';

// Round numbers so every expected value can be checked by hand.
const card: RateCard = {
  currency: 'AUD',
  labourRatePerHour: 60,
  callOutFee: 0,
  minimumCharge: 100,
  marginPct: 0.25,
  taxPct: 0.1,
  consumablesPerM2: 0.5,
  travel: { flatFee: 10, perKm: 1 },
  applyMultipliersToFixedPrices: false,
  services: {
    window: { label: 'Window', pricing: 'hourly', m2PerHour: 20, twoSided: true },
    floor_hard: { label: 'Hard floor', pricing: 'hourly', m2PerHour: 60 },
    panel: {
      label: 'Window panel',
      pricing: 'per_unit',
      pricePerUnit: 7,
      unitName: 'panel',
      minutesPerUnit: 6,
      twoSided: true,
    },
    paving: { label: 'Paving', pricing: 'per_m2', pricePerM2: 5, m2PerHour: 40 },
  },
  soilingMultipliers: { light: 1, moderate: 1.25, heavy: 1.6 },
  heightMultipliers: { ground: 1, ladder: 1.3, high_access: 1.8 },
  accessMultipliers: { easy: 1, restricted: 1.2, difficult: 1.5 },
  frequencyMultipliers: { one_off: 1, weekly: 0.8, fortnightly: 0.85, monthly: 0.9 },
};

// Fixed-price tests use a card without minimum charge or travel so totals are just the line prices.
const fixedCard: RateCard = { ...card, minimumCharge: 0, travel: { flatFee: 0, perKm: 0 } };

const window20: SurfaceItem = { id: 'w1', type: 'window', areaM2: 20, soiling: 'moderate' };
const panels5: SurfaceItem = { id: 'p1', type: 'panel', areaM2: 12, unitCount: 5, soiling: 'light' };
const paving40: SurfaceItem = { id: 'd1', type: 'paving', areaM2: 40, soiling: 'light' };

describe('hourly services', () => {
  it('prices labour + consumables + travel, margin, tax', () => {
    const q = quote({ surfaces: [window20], travelKm: 10 }, card);
    // hours = 20/20 * 1.25 = 1.25 → labour 75; consumables 10; travel 20; cost 105
    expect(q.totalHours.expected).toBeCloseTo(1.25);
    expect(q.travelCost).toBe(20);
    expect(q.cost.expected).toBe(105);
    expect(q.priceExTax.expected).toBe(140); // 105 / 0.75
    expect(q.tax.expected).toBe(14);
    expect(q.total.expected).toBe(154);
    expect(q.minimumChargeApplied).toBe(false);
  });

  it('applies the minimum charge to small jobs', () => {
    const q = quote({ surfaces: [{ id: 'f1', type: 'floor_hard', areaM2: 10, soiling: 'light' }] }, card);
    // cost = 10 labour + 5 consumables + 10 travel = 25 → 33.33 at margin, below minimum
    expect(q.priceExTax.expected).toBe(100);
    expect(q.total.expected).toBe(110);
    expect(q.minimumChargeApplied).toBe(true);
  });

  it('carries the area uncertainty through to a price range', () => {
    const q = quote({ surfaces: [{ ...window20, areaRangeM2: [16, 26] }] }, card);
    expect(q.priceExTax.low).toBe(104); // (60 + 8 + 10) / 0.75
    expect(q.priceExTax.expected).toBeCloseTo(126.67);
    expect(q.priceExTax.high).toBeCloseTo(160.67); // (97.5 + 13 + 10) / 0.75
  });

  it('stacks soiling, height, access and frequency multipliers', () => {
    const q = quote(
      {
        surfaces: [{ ...window20, soiling: 'heavy', height: 'ladder', access: 'restricted' }],
        frequency: 'weekly',
      },
      card,
    );
    expect(q.totalHours.expected).toBeCloseTo(1.6 * 1.3 * 1.2 * 0.8);
  });

  it('doubles the work when both sides are cleaned', () => {
    const q = quote({ surfaces: [{ ...window20, sides: 2 }] }, card);
    expect(q.lines[0]!.quantity.expected).toBe(40);
    expect(q.totalHours.expected).toBeCloseTo(2.5);
  });

  it('uses a per-surface consumables override', () => {
    const custom: RateCard = {
      ...card,
      services: { window: { label: 'Window', pricing: 'hourly', m2PerHour: 20, consumablesPerM2: 2 } },
    };
    const q = quote({ surfaces: [window20] }, custom);
    expect(q.lines[0]!.consumablesCost.expected).toBe(40);
  });
});

describe('per-unit services', () => {
  it('prices count × unit price, no margin', () => {
    const q = quote({ surfaces: [panels5] }, fixedCard);
    expect(q.lines[0]).toMatchObject({ unit: 'panel', pricing: 'per_unit' });
    expect(q.priceExTax.expected).toBe(35);
    expect(q.total.expected).toBe(38.5);
    expect(q.totalHours.expected).toBeCloseTo(0.5); // 5 × 6 min
  });

  it('charges per side', () => {
    const q = quote({ surfaces: [{ ...panels5, sides: 2 }] }, fixedCard);
    expect(q.lines[0]!.quantity.expected).toBe(10);
    expect(q.priceExTax.expected).toBe(70);
  });

  it('carries the count uncertainty through to a price range', () => {
    const q = quote({ surfaces: [{ ...panels5, unitRange: [4, 7] }] }, fixedCard);
    expect([q.priceExTax.low, q.priceExTax.high]).toEqual([28, 49]);
  });

  it('needs a unit count', () => {
    expect(() => quote({ surfaces: [{ ...panels5, unitCount: undefined }] }, fixedCard)).toThrow(/panel count/);
  });

  it('still respects the minimum charge', () => {
    const q = quote({ surfaces: [{ ...panels5, unitCount: 1 }] }, card);
    expect(q.priceExTax.expected).toBe(100);
    expect(q.minimumChargeApplied).toBe(true);
  });
});

describe('per-m² services', () => {
  it('prices area × rate', () => {
    const q = quote({ surfaces: [paving40] }, fixedCard);
    expect(q.priceExTax.expected).toBe(200);
    expect(q.totalHours.expected).toBe(1);
  });
});

describe('multipliers on fixed prices', () => {
  const ladderPanels: SurfaceItem = { ...panels5, height: 'ladder' };

  it('scale time but not price by default', () => {
    const q = quote({ surfaces: [ladderPanels] }, fixedCard);
    expect(q.priceExTax.expected).toBe(35);
    expect(q.totalHours.expected).toBeCloseTo(0.65);
  });

  it('scale price too when the card says so', () => {
    const q = quote({ surfaces: [ladderPanels] }, { ...fixedCard, applyMultipliersToFixedPrices: true });
    expect(q.priceExTax.expected).toBe(45.5);
  });
});

describe('call-out fee', () => {
  it('is added to every job as a sell price, before tax', () => {
    const q = quote({ surfaces: [panels5] }, { ...fixedCard, callOutFee: 30 });
    expect(q.callOutFee).toBe(30);
    expect(q.priceExTax.expected).toBe(65); // 35 + 30
    expect(q.total.expected).toBe(71.5);
  });

  it('counts towards the minimum charge', () => {
    const q = quote({ surfaces: [panels5] }, { ...fixedCard, callOutFee: 30, minimumCharge: 100 });
    expect(q.priceExTax.expected).toBe(100);
    expect(q.minimumChargeApplied).toBe(true);
  });

  it('cannot be negative', () => {
    expect(() => quote({ surfaces: [panels5] }, { ...fixedCard, callOutFee: -5 })).toThrow(/callOutFee/);
  });
});

describe('mixed quotes', () => {
  it('applies margin to hourly work only and adds fixed prices on top', () => {
    const q = quote({ surfaces: [window20, paving40] }, card);
    // hourly: (75 + 10 + 10 travel) / 0.75 = 126.67; fixed: 200
    expect(q.cost.expected).toBe(95);
    expect(q.fixedPrice.expected).toBe(200);
    expect(q.priceExTax.expected).toBeCloseTo(326.67);
  });
});

describe('validation', () => {
  it('rejects bad input with clear errors', () => {
    expect(() => quote({ surfaces: [] }, card)).toThrow(PricingError);
    expect(() => quote({ surfaces: [{ ...window20, type: 'roof' }] }, card)).toThrow(/roof/);
    expect(() => quote({ surfaces: [{ ...window20, areaM2: 0 }] }, card)).toThrow(/area/);
    expect(() => quote({ surfaces: [{ ...window20, areaRangeM2: [22, 30] }] }, card)).toThrow(/range/);
    expect(() => quote({ surfaces: [{ ...window20, sides: 3 as 1 }] }, card)).toThrow(/sides/);
    expect(() => quote({ surfaces: [{ ...paving40, sides: 2 }] }, card)).toThrow(/two sides/);
    expect(() => quote({ surfaces: [window20], travelKm: -1 }, card)).toThrow(/travelKm/);
    expect(() => quote({ surfaces: [window20] }, { ...card, marginPct: 1 })).toThrow(/marginPct/);
  });
});

describe('built-in rate cards', () => {
  it('default AU card produces a sane quote', () => {
    const q = quote({ surfaces: [window20] }, DEFAULT_AU_RATE_CARD);
    expect(q.total.expected).toBeGreaterThanOrEqual(DEFAULT_AU_RATE_CARD.minimumCharge);
  });

  it('pilot card matches the price list: $7 per panel per side, $5/m² pressure washing', () => {
    const q = quote(
      {
        surfaces: [
          { id: 'w', type: 'window', areaM2: 10, unitCount: 6, sides: 2, soiling: 'light' },
          { id: 'd', type: 'paving', areaM2: 30, soiling: 'moderate' },
        ],
      },
      PILOT_RATE_CARD,
    );
    expect(q.priceExTax.expected).toBe(6 * 2 * 7 + 30 * 5);
  });

  it('pilot card times a 16-pane bifold door, both sides, at 45 minutes', () => {
    const q = quote(
      { surfaces: [{ id: 'b', type: 'glass_door', areaM2: 3, unitCount: 16, sides: 2, soiling: 'light' }] },
      PILOT_RATE_CARD,
    );
    expect(q.totalHours.expected).toBeCloseTo(0.75);
    expect(q.total.expected).toBe(246.4);
  });
});

describe('extras and discounts', () => {
  it('adds extras at their sell price, before tax', () => {
    const q = quote({ surfaces: [paving40], extras: [{ label: 'Gutter clean', amount: 80 }] }, fixedCard);
    // paving 40 × 5 = 200 + 80 extra
    expect(q.priceExTax.expected).toBe(280);
    expect(q.total.expected).toBe(308);
    expect(q.extras).toEqual([{ label: 'Gutter clean', amount: 80 }]);
  });

  it('takes a percentage discount off the job price before tax', () => {
    const q = quote({ surfaces: [paving40], discount: { kind: 'percent', value: 10 } }, fixedCard);
    expect(q.discount?.amount.expected).toBe(20);
    expect(q.priceExTax.expected).toBe(180);
    expect(q.total.expected).toBe(198);
  });

  it('takes a fixed discount off, but never below zero', () => {
    const q = quote({ surfaces: [paving40], discount: { kind: 'amount', value: 500 } }, fixedCard);
    expect(q.discount?.amount.expected).toBe(200);
    expect(q.priceExTax.expected).toBe(0);
  });

  it('still applies the minimum charge after a discount', () => {
    const q = quote({ surfaces: [paving40], discount: { kind: 'amount', value: 150 } }, { ...fixedCard, minimumCharge: 100 });
    expect(q.priceExTax.expected).toBe(100);
    expect(q.minimumChargeApplied).toBe(true);
  });

  it('rejects bad extras and discounts', () => {
    expect(() => quote({ surfaces: [paving40], extras: [{ label: ' ', amount: 10 }] }, fixedCard)).toThrow(PricingError);
    expect(() => quote({ surfaces: [paving40], extras: [{ label: 'Gutters', amount: 0 }] }, fixedCard)).toThrow(PricingError);
    expect(() => quote({ surfaces: [paving40], discount: { kind: 'percent', value: 120 } }, fixedCard)).toThrow(PricingError);
    expect(() => quote({ surfaces: [paving40], discount: { kind: 'amount', value: -5 } }, fixedCard)).toThrow(PricingError);
  });
});
