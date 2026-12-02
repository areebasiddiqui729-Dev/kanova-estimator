import type { Band, Frequency, Quote, QuoteInput, QuoteLine, RateCard, SurfaceItem } from './types.ts';

export class PricingError extends Error {
  override name = 'PricingError';
}

const band = (f: (key: keyof Band) => number): Band => ({
  low: f('low'),
  expected: f('expected'),
  high: f('high'),
});

const ZERO: Band = { low: 0, expected: 0, high: 0 };

const sumBands = (bands: Band[]): Band => band((k) => bands.reduce((acc, b) => acc + b[k], 0));

const cents = (n: number) => Math.round(n * 100) / 100;
const roundBand = (b: Band): Band => band((k) => cents(b[k]));

function toBand(id: string, what: string, value: number, range?: [number, number]): Band {
  if (!(value > 0)) throw new PricingError(`Surface "${id}" ${what} must be > 0`);
  const [low, high] = range ?? [value, value];
  if (!(low > 0 && low <= value && value <= high)) {
    throw new PricingError(`Surface "${id}" ${what} range must satisfy 0 < low <= value <= high`);
  }
  return { low, expected: value, high };
}

function priceSurface(s: SurfaceItem, card: RateCard, frequency: Frequency): QuoteLine {
  const service = card.services[s.type];
  if (!service) throw new PricingError(`No rate for surface type "${s.type}"`);

  const sides = s.sides ?? 1;
  if (sides !== 1 && sides !== 2) throw new PricingError(`Surface "${s.id}" sides must be 1 or 2`);
  if (sides === 2 && !service.twoSided) {
    throw new PricingError(`Surface type "${s.type}" can't be cleaned on two sides`);
  }

  const area = toBand(s.id, 'area', s.areaM2, s.areaRangeM2);
  const areaAllSides = band((k) => area[k] * sides);

  const factor =
    card.soilingMultipliers[s.soiling] *
    card.heightMultipliers[s.height ?? 'ground'] *
    card.accessMultipliers[s.access ?? 'easy'] *
    card.frequencyMultipliers[frequency];
  const priceFactor = card.applyMultipliersToFixedPrices ? factor : 1;

  const line = { surfaceId: s.id, type: s.type, label: service.label, pricing: service.pricing };

  switch (service.pricing) {
    case 'hourly': {
      if (!(service.m2PerHour > 0)) throw new PricingError(`m2PerHour for "${s.type}" must be > 0`);
      const hours = band((k) => (areaAllSides[k] / service.m2PerHour) * factor);
      const consumablesPerM2 = service.consumablesPerM2 ?? card.consumablesPerM2;
      return {
        ...line,
        quantity: areaAllSides,
        unit: 'm²',
        hours,
        labourCost: band((k) => hours[k] * card.labourRatePerHour),
        consumablesCost: band((k) => areaAllSides[k] * consumablesPerM2),
        fixedPrice: ZERO,
      };
    }
    case 'per_m2': {
      const { m2PerHour } = service;
      return {
        ...line,
        quantity: areaAllSides,
        unit: 'm²',
        hours: m2PerHour ? band((k) => (areaAllSides[k] / m2PerHour) * factor) : ZERO,
        labourCost: ZERO,
        consumablesCost: ZERO,
        fixedPrice: band((k) => areaAllSides[k] * service.pricePerM2 * priceFactor),
      };
    }
    case 'per_unit': {
      if (s.unitCount === undefined) {
        throw new PricingError(`Surface "${s.id}" needs a ${service.unitName} count`);
      }
      const units = toBand(s.id, `${service.unitName} count`, s.unitCount, s.unitRange);
      const unitsAllSides = band((k) => units[k] * sides);
      const { minutesPerUnit } = service;
      return {
        ...line,
        quantity: unitsAllSides,
        unit: service.unitName,
        hours: minutesPerUnit ? band((k) => ((unitsAllSides[k] * minutesPerUnit) / 60) * factor) : ZERO,
        labourCost: ZERO,
        consumablesCost: ZERO,
        fixedPrice: band((k) => unitsAllSides[k] * service.pricePerUnit * priceFactor),
      };
    }
  }
}

export function quote(input: QuoteInput, card: RateCard): Quote {
  if (input.surfaces.length === 0) throw new PricingError('Quote needs at least one surface');
  if (!(card.marginPct >= 0 && card.marginPct < 1)) {
    throw new PricingError('marginPct must be in [0, 1)');
  }
  if (!(card.callOutFee >= 0 && card.minimumCharge >= 0)) {
    throw new PricingError('callOutFee and minimumCharge cannot be negative');
  }
  if (input.travelKm !== undefined && input.travelKm < 0) {
    throw new PricingError('travelKm cannot be negative');
  }

  const extras = input.extras ?? [];
  for (const e of extras) {
    if (!e.label.trim()) throw new PricingError('Each extra needs a description');
    if (!(e.amount > 0)) throw new PricingError(`Extra "${e.label}" must cost more than 0`);
  }
  const discount = input.discount;
  if (discount) {
    if (!(discount.value >= 0)) throw new PricingError('Discount cannot be negative');
    if (discount.kind === 'percent' && discount.value > 100) throw new PricingError('Discount cannot be more than 100%');
  }

  const lines = input.surfaces.map((s) => priceSurface(s, card, input.frequency ?? 'one_off'));
  const travelCost = card.travel.flatFee + card.travel.perKm * (input.travelKm ?? 0);

  const labour = sumBands(lines.map((l) => l.labourCost));
  const consumables = sumBands(lines.map((l) => l.consumablesCost));
  const fixedPrice = sumBands(lines.map((l) => l.fixedPrice));
  const cost = band((k) => labour[k] + consumables[k] + travelCost);
  const extrasTotal = extras.reduce((s, e) => s + e.amount, 0);

  const beforeDiscount = band((k) => cost[k] / (1 - card.marginPct) + fixedPrice[k] + card.callOutFee + extrasTotal);
  const discountAmount = band((k) =>
    !discount ? 0 : discount.kind === 'percent' ? beforeDiscount[k] * (discount.value / 100) : Math.min(discount.value, beforeDiscount[k]),
  );
  const beforeMinimum = band((k) => beforeDiscount[k] - discountAmount[k]);
  const priceExTax = band((k) => Math.max(beforeMinimum[k], card.minimumCharge));
  const tax = band((k) => priceExTax[k] * card.taxPct);

  return {
    currency: card.currency,
    lines,
    totalHours: sumBands(lines.map((l) => l.hours)),
    travelCost: cents(travelCost),
    cost: roundBand(cost),
    fixedPrice: roundBand(fixedPrice),
    callOutFee: cents(card.callOutFee),
    extras: extras.map((e) => ({ label: e.label.trim(), amount: cents(e.amount) })),
    ...(discount && discount.value > 0 && { discount: { ...discount, amount: roundBand(discountAmount) } }),
    priceExTax: roundBand(priceExTax),
    tax: roundBand(tax),
    total: roundBand(band((k) => priceExTax[k] + tax[k])),
    minimumChargeApplied: beforeMinimum.expected < card.minimumCharge,
  };
}
