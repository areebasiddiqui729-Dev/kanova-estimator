import type { Access, Height, RateCard, Sides, Soiling, SurfaceItem } from '@kanova/pricing';

/** What the vision model needs to know about each surface type the business prices. */
export interface SurfaceTypeInfo {
  type: string;
  label: string;
  /** Set when the service is priced per counted unit, e.g. "panel". */
  unitName?: string;
  /** The business's own definition of one unit. */
  countingRule?: string;
  twoSided: boolean;
}

export function catalogueFromRateCard(card: RateCard): SurfaceTypeInfo[] {
  return Object.entries(card.services).map(([type, s]) => ({
    type,
    label: s.label,
    ...(s.pricing === 'per_unit' && { unitName: s.unitName, countingRule: s.countingRule }),
    twoSided: s.twoSided ?? false,
  }));
}

/** One surface as reported by the vision model. Field names match the JSON schema. */
export interface VisionSurface {
  type: string;
  description: string;
  area_m2: number;
  area_low_m2: number;
  area_high_m2: number;
  /** Counted units (e.g. glass panels) for per-unit services; 0 otherwise. */
  unit_count: number;
  unit_count_low: number;
  unit_count_high: number;
  soiling: Soiling;
  height: Height;
  access: Access;
  /** 0–1: model's confidence in the type, area and count. */
  confidence: number;
  /** Which scale references the estimate relied on. */
  scale_cues: string;
}

export interface VisionResult {
  surfaces: VisionSurface[];
  reference_object_found: boolean;
  notes: string;
}

/** JSON schema for structured output. Surface types come from the business's rate card. */
export function buildOutputSchema(surfaceTypes: string[]) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['surfaces', 'reference_object_found', 'notes'],
    properties: {
      surfaces: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: [
            'type',
            'description',
            'area_m2',
            'area_low_m2',
            'area_high_m2',
            'unit_count',
            'unit_count_low',
            'unit_count_high',
            'soiling',
            'height',
            'access',
            'confidence',
            'scale_cues',
          ],
          properties: {
            type: { type: 'string', enum: surfaceTypes },
            description: { type: 'string' },
            area_m2: { type: 'number' },
            area_low_m2: { type: 'number' },
            area_high_m2: { type: 'number' },
            unit_count: { type: 'integer' },
            unit_count_low: { type: 'integer' },
            unit_count_high: { type: 'integer' },
            soiling: { type: 'string', enum: ['light', 'moderate', 'heavy'] },
            height: { type: 'string', enum: ['ground', 'ladder', 'high_access'] },
            access: { type: 'string', enum: ['easy', 'restricted', 'difficult'] },
            confidence: { type: 'number' },
            scale_cues: { type: 'string' },
          },
        },
      },
      reference_object_found: { type: 'boolean' },
      notes: { type: 'string' },
    },
  };
}

/** Orders a range around its estimate: floor <= low <= value <= high. */
function orderRange(value: number, low: number, high: number, floor: number): [number, number] {
  return [Math.min(Math.max(low, floor), value), Math.max(high, value)];
}

/**
 * Defends against values the schema can't constrain: drops unusable surfaces,
 * orders ranges so low <= estimate <= high, clamps confidence to 0–1.
 * Per-unit surfaces with no count are dropped and noted, since they can't be priced.
 */
export function normaliseResult(raw: VisionResult, catalogue: SurfaceTypeInfo[]): VisionResult {
  const byType = new Map(catalogue.map((c) => [c.type, c]));
  const dropped: string[] = [];

  const surfaces = raw.surfaces.flatMap((s) => {
    const info = byType.get(s.type);
    if (!info || !(s.area_m2 > 0)) return [];

    const count = Math.max(0, Math.round(s.unit_count));
    if (info.unitName && count < 1) {
      dropped.push(`${s.description} (no ${info.unitName} count)`);
      return [];
    }

    const [areaLow, areaHigh] = orderRange(s.area_m2, s.area_low_m2 > 0 ? s.area_low_m2 : s.area_m2, s.area_high_m2, 0);
    const [countLow, countHigh] =
      count > 0
        ? orderRange(count, Math.round(s.unit_count_low), Math.round(s.unit_count_high), 1)
        : [0, 0];

    return [
      {
        ...s,
        area_low_m2: areaLow,
        area_high_m2: areaHigh,
        unit_count: count,
        unit_count_low: countLow,
        unit_count_high: countHigh,
        confidence: Math.min(1, Math.max(0, s.confidence)),
      },
    ];
  });

  const notes = dropped.length
    ? [raw.notes, `Left out, couldn't price: ${dropped.join('; ')}.`].filter(Boolean).join(' ')
    : raw.notes;
  return { ...raw, surfaces, notes };
}

/**
 * Converts vision output into pricing-engine input.
 * `sides` applies only to surfaces that can be cleaned on both sides (glass).
 */
export function toSurfaceItems(
  result: VisionResult,
  catalogue: SurfaceTypeInfo[],
  opts: { sides?: Sides } = {},
): SurfaceItem[] {
  const twoSided = new Set(catalogue.filter((c) => c.twoSided).map((c) => c.type));
  return result.surfaces.map((s, i) => ({
    id: `s${i + 1}`,
    type: s.type,
    areaM2: s.area_m2,
    areaRangeM2: [s.area_low_m2, s.area_high_m2],
    ...(s.unit_count > 0 && {
      unitCount: s.unit_count,
      unitRange: [s.unit_count_low, s.unit_count_high] as [number, number],
    }),
    ...(opts.sides && twoSided.has(s.type) && { sides: opts.sides }),
    soiling: s.soiling,
    height: s.height,
    access: s.access,
  }));
}
