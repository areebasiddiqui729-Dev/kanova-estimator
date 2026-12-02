import type { RateCard } from './types.ts';

const STANDARD_MULTIPLIERS = {
  soilingMultipliers: { light: 1, moderate: 1.3, heavy: 1.8 },
  heightMultipliers: { ground: 1, ladder: 1.4, high_access: 2 },
  accessMultipliers: { easy: 1, restricted: 1.2, difficult: 1.5 },
  frequencyMultipliers: { one_off: 1, weekly: 0.75, fortnightly: 0.8, monthly: 0.9 },
} satisfies Pick<RateCard, 'soilingMultipliers' | 'heightMultipliers' | 'accessMultipliers' | 'frequencyMultipliers'>;

/**
 * Generic hourly-priced card for an Australian cleaning business.
 * PLACEHOLDER numbers — replace with pilot job data (quoted vs actual hours)
 * before trusting any quote. Productivity assumes light soiling, ground level, easy access.
 */
export const DEFAULT_AU_RATE_CARD: RateCard = {
  currency: 'AUD',
  labourRatePerHour: 55,
  callOutFee: 0,
  minimumCharge: 120,
  marginPct: 0.2,
  taxPct: 0.1,
  consumablesPerM2: 0.3,
  travel: { flatFee: 0, perKm: 0.9 },
  applyMultipliersToFixedPrices: true,
  services: {
    window: { label: 'Window glass, one side', pricing: 'hourly', m2PerHour: 25, twoSided: true },
    glass_door: { label: 'Glass door, one side', pricing: 'hourly', m2PerHour: 25, twoSided: true },
    floor_hard: { label: 'Hard floor: tile, timber, vinyl, concrete', pricing: 'hourly', m2PerHour: 80 },
    floor_carpet: { label: 'Carpet', pricing: 'hourly', m2PerHour: 100 },
    wall: { label: 'Interior wall, excluding windows and doors', pricing: 'hourly', m2PerHour: 20 },
    benchtop: { label: 'Benchtop top surface', pricing: 'hourly', m2PerHour: 25 },
    tiles_wet_area: {
      label: 'Bathroom, shower or laundry tiles',
      pricing: 'hourly',
      m2PerHour: 12,
      consumablesPerM2: 0.6,
    },
  },
  ...STANDARD_MULTIPLIERS,
};

/** Pilot business counts every visible pane: a bifold leaf split into 4 by bars is 4 panels. */
const PILOT_PANEL_RULE =
  'Every individual pane of glass is one panel, including panes separated only by glazing bars or muntins. ' +
  'Example: a 4-leaf bifold door with each leaf divided into 4 panes by horizontal bars is 16 panels.';

/**
 * Minutes per panel per side. From the pilot: a 4-leaf bifold door (16 panes) takes
 * 45 minutes for both sides = 32 panel-sides. One data point — calibrate as job times come in.
 * Windows use the same figure until there's window-specific data.
 */
const PILOT_MINUTES_PER_PANEL = 45 / 32;

/**
 * Pilot business price list: windows $7 per panel per side, pressure washing $5/m².
 * Prices are ex GST. Open questions are marked TODO.
 */
export const PILOT_RATE_CARD: RateCard = {
  currency: 'AUD',
  labourRatePerHour: 55, // only used for hourly services, none yet
  callOutFee: 0, // none for now; editable
  minimumCharge: 0, // none for now; editable
  marginPct: 0,
  taxPct: 0.1,
  consumablesPerM2: 0,
  travel: { flatFee: 0, perKm: 0 },
  applyMultipliersToFixedPrices: false, // TODO: surcharges for ladder / high access / heavy soiling are planned, amounts TBD
  services: {
    window: {
      label: 'Window glass',
      twoSided: true,
      pricing: 'per_unit',
      pricePerUnit: 7,
      unitName: 'panel',
      countingRule: PILOT_PANEL_RULE,
      minutesPerUnit: PILOT_MINUTES_PER_PANEL,
    },
    glass_door: {
      label: 'Glass in doors: sliding, hinged, bifold, French',
      twoSided: true,
      pricing: 'per_unit',
      pricePerUnit: 7,
      unitName: 'panel',
      countingRule: PILOT_PANEL_RULE,
      minutesPerUnit: PILOT_MINUTES_PER_PANEL,
    },
    paving: {
      label: 'Pressure washing: driveways, paths, patios, pavers, concrete',
      pricing: 'per_m2',
      pricePerM2: 5,
      m2PerHour: 30, // TODO: placeholder
    },
    decking: {
      label: 'Pressure washing: timber or composite decking',
      pricing: 'per_m2',
      pricePerM2: 5,
      m2PerHour: 20, // TODO: placeholder
    },
    exterior_wall: {
      label: 'Pressure washing: exterior walls, brick, render, cladding, fences',
      pricing: 'per_m2',
      pricePerM2: 5,
      m2PerHour: 25, // TODO: placeholder
    },
  },
  ...STANDARD_MULTIPLIERS,
};
