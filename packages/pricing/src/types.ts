export type Soiling = 'light' | 'moderate' | 'heavy';
export type Height = 'ground' | 'ladder' | 'high_access';
export type Access = 'easy' | 'restricted' | 'difficult';
export type Frequency = 'one_off' | 'weekly' | 'fortnightly' | 'monthly';
export type Sides = 1 | 2;

/** Surface types are open-ended strings so each business can add its own. */
export type SurfaceType = string;

interface ServiceBase {
  /** Plain-English description; also tells the vision model what this type covers. */
  label: string;
  /** Can be cleaned inside and outside (glass). Only these surfaces take sides = 2. */
  twoSided?: boolean;
}

/** Priced by time: area ÷ m2PerHour × labour rate, plus consumables, then margin. */
export interface HourlyService extends ServiceBase {
  pricing: 'hourly';
  /** Square metres one cleaner completes per hour at light soiling, ground level, easy access. */
  m2PerHour: number;
  /** Overrides the rate card's default consumables cost for this surface. */
  consumablesPerM2?: number;
}

/** Fixed sell price per square metre (e.g. pressure washing $5/m²). */
export interface PerM2Service extends ServiceBase {
  pricing: 'per_m2';
  pricePerM2: number;
  /** Optional, for scheduling and calibration — does not affect price. */
  m2PerHour?: number;
}

/** Fixed sell price per counted unit (e.g. $7 per window panel, per side). */
export interface PerUnitService extends ServiceBase {
  pricing: 'per_unit';
  pricePerUnit: number;
  unitName: string;
  /** How this business counts a unit, in plain English. Given to the vision model verbatim. */
  countingRule?: string;
  /** Optional, for scheduling and calibration — does not affect price. */
  minutesPerUnit?: number;
}

export type ServiceRate = HourlyService | PerM2Service | PerUnitService;

/** Everything a business can tune. One per business (later: per service line). */
export interface RateCard {
  currency: string;
  labourRatePerHour: number;
  /** Fixed sell price added to every job, ex tax. 0 = none. */
  callOutFee: number;
  /** Floor on the job price ex tax, call-out fee included. 0 = none. */
  minimumCharge: number;
  /** True margin, 0–1, applied to hourly work and travel: price = cost / (1 - marginPct). Fixed prices are already sell prices. */
  marginPct: number;
  /** Tax added on top of the ex-tax price (AU GST = 0.1). */
  taxPct: number;
  /** Default consumables cost for hourly services. */
  consumablesPerM2: number;
  travel: { flatFee: number; perKm: number };
  services: Record<SurfaceType, ServiceRate>;
  /** Multipliers always scale time; when true they also scale fixed per-m²/per-unit prices (surcharges). */
  applyMultipliersToFixedPrices: boolean;
  /** 1 means no change. */
  soilingMultipliers: Record<Soiling, number>;
  heightMultipliers: Record<Height, number>;
  accessMultipliers: Record<Access, number>;
  frequencyMultipliers: Record<Frequency, number>;
  /** When time figures were last tuned to real job times (ISO); later jobs are compared from here. */
  timeCalibratedAt?: string;
}

export interface SurfaceItem {
  id: string;
  type: SurfaceType;
  areaM2: number;
  /** [low, high] bounds from the measurement method; defaults to exact. */
  areaRangeM2?: [number, number];
  /** Required for per-unit services, e.g. number of window panels. */
  unitCount?: number;
  unitRange?: [number, number];
  /** 2 = inside and outside. Defaults to 1. */
  sides?: Sides;
  soiling: Soiling;
  height?: Height;
  access?: Access;
}

/** A line the photos can't show, at a fixed sell price ex tax (e.g. "Gutter clean" $80). */
export interface ExtraLine {
  label: string;
  amount: number;
}

/** Taken off the job price ex tax, before the minimum charge and tax. */
export interface DiscountInput {
  kind: 'percent' | 'amount';
  value: number;
}

export interface QuoteInput {
  surfaces: SurfaceItem[];
  frequency?: Frequency;
  travelKm?: number;
  extras?: ExtraLine[];
  discount?: DiscountInput;
}

/** A value with its uncertainty range. */
export interface Band {
  low: number;
  expected: number;
  high: number;
}

export interface QuoteLine {
  surfaceId: string;
  type: SurfaceType;
  label: string;
  pricing: ServiceRate['pricing'];
  /** What the line is priced on, sides included: m² for hourly/per_m2, units for per_unit. */
  quantity: Band;
  unit: string;
  hours: Band;
  /** Hourly services only (pre-margin). */
  labourCost: Band;
  consumablesCost: Band;
  /** Per-m² and per-unit services only (sell price, ex tax). */
  fixedPrice: Band;
}

export interface Quote {
  currency: string;
  lines: QuoteLine[];
  totalHours: Band;
  travelCost: number;
  /** Hourly labour + consumables + travel, before margin. */
  cost: Band;
  /** Sum of fixed-price lines. */
  fixedPrice: Band;
  callOutFee: number;
  /** Optional: quotes saved before extras and discounts existed don't have them. */
  extras?: ExtraLine[];
  /** The discount as entered, and the amount it took off each band. */
  discount?: DiscountInput & { amount: Band };
  priceExTax: Band;
  tax: Band;
  total: Band;
  minimumChargeApplied: boolean;
}
