import type { Access, DiscountInput, ExtraLine, Height, Sides, Soiling, SurfaceItem } from '@kanova/pricing';
import { toSurfaceItems, type SurfaceTypeInfo, type VisionResult } from '@kanova/vision/schema';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { Photo } from './photos';
import type { QuoteRow } from './quotes';

/** What the AI originally said — kept so corrections can later be compared against it. */
export interface AiEstimate {
  description: string;
  confidence: number;
  areaM2: number;
  areaRangeM2: [number, number];
  unitCount?: number;
  unitRange?: [number, number];
  /** Optional: quotes saved before these were recorded don't have them. */
  soiling?: Soiling;
  height?: Height;
  access?: Access;
  /** The estimate used an A4 sheet or card in the photo as its scale. */
  referenceUsed?: boolean;
  /** What the estimate was based on. */
  source?: EstimateSource;
}

export type EstimateSource = 'photos' | 'description' | 'both';

/** What was measured or counted on site, for checking the AI's accuracy. */
export interface Measured {
  areaM2?: number;
  unitCount?: number;
}

export interface DraftSurface extends SurfaceItem {
  ai?: AiEstimate;
  measured?: Measured;
}

export interface DraftCustomer {
  /** Set when picked from saved customers. */
  id: string | null;
  name: string;
  phone: string;
  email: string;
}

export interface Draft {
  photos: Photo[];
  bothSides: boolean;
  /** The user placed an A4 sheet or card in the photos. */
  reference: boolean;
  /** The job described in the user's words: a voice note turned into text, or typed. */
  description: string;
  surfaces: DraftSurface[];
  notes: string;
  extras: ExtraLine[];
  discount: DiscountInput | null;
  title: string;
  customer: DraftCustomer;
}

const EMPTY_CUSTOMER: DraftCustomer = { id: null, name: '', phone: '', email: '' };

const EMPTY_DRAFT: Draft = {
  photos: [],
  bothSides: true,
  reference: false,
  description: '',
  surfaces: [],
  notes: '',
  extras: [],
  discount: null,
  title: '',
  customer: EMPTY_CUSTOMER,
};

export function surfacesFromVision(
  result: VisionResult,
  catalogue: SurfaceTypeInfo[],
  sides: Sides,
  source: EstimateSource = 'photos',
): DraftSurface[] {
  const items = toSurfaceItems(result, catalogue, { sides });
  return items.map((item, i) => {
    const v = result.surfaces[i]!;
    return {
      ...item,
      ai: {
        description: v.description,
        confidence: v.confidence,
        areaM2: v.area_m2,
        areaRangeM2: [v.area_low_m2, v.area_high_m2],
        soiling: v.soiling,
        height: v.height,
        access: v.access,
        referenceUsed: result.reference_object_found,
        source,
        ...(item.unitCount !== undefined && { unitCount: item.unitCount, unitRange: item.unitRange }),
      },
    };
  });
}

/** A new draft that repeats a saved quote: same surfaces, extras, discount and customer; no photos. */
export function draftFromQuote(row: QuoteRow): Draft {
  const discount = row.quote.discount;
  return {
    ...EMPTY_DRAFT,
    bothSides: row.surfaces.some((s) => s.sides === 2),
    surfaces: row.surfaces.map(({ measured: _measured, ...s }, i) => ({ ...s, id: `d${i}${Date.now().toString(36)}` })),
    extras: row.quote.extras ?? [],
    discount: discount ? { kind: discount.kind, value: discount.value } : null,
    title: row.title,
    customer: {
      id: row.customer_id,
      name: row.customer_name ?? '',
      phone: row.customer_phone ?? '',
      email: row.customer_email ?? '',
    },
  };
}

interface DraftContextValue {
  draft: Draft;
  updateDraft: (update: (d: Draft) => Draft) => void;
  resetDraft: () => void;
  replaceDraft: (d: Draft) => void;
}

const DraftContext = createContext<DraftContextValue | null>(null);

export function DraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const updateDraft = useCallback((update: (d: Draft) => Draft) => setDraft(update), []);
  const resetDraft = useCallback(() => setDraft(EMPTY_DRAFT), []);
  const replaceDraft = useCallback((d: Draft) => setDraft(d), []);
  return <DraftContext.Provider value={{ draft, updateDraft, resetDraft, replaceDraft }}>{children}</DraftContext.Provider>;
}

export function useDraft(): DraftContextValue {
  const ctx = useContext(DraftContext);
  if (!ctx) throw new Error('useDraft must be used inside DraftProvider');
  return ctx;
}
