// Runtime-neutral estimate call: no Node-only dependencies, so it also runs in Deno (Supabase Edge Functions).
// Relative imports carry explicit .ts extensions for the same reason.
import Anthropic from '@anthropic-ai/sdk';
import { SYSTEM_PROMPT, userPrompt } from './prompt.ts';
import { buildOutputSchema, normaliseResult, type SurfaceTypeInfo, type VisionResult } from './schema.ts';

export const DEFAULT_MODEL = 'claude-opus-5-5';

export class EstimateError extends Error {
  override name = 'EstimateError';
}

export interface EstimateOptions {
  /** Surface types the business prices — normally `catalogueFromRateCard(card)`. */
  catalogue: SurfaceTypeInfo[];
  client?: Anthropic;
  model?: string;
  /** The user says an A4 sheet or card is in at least one photo. */
  referenceObject?: boolean;
  /** The user's own description of the job (spoken or typed). Enough on its own, without photos. */
  description?: string;
}

/**
 * Estimates surfaces from photos that are already JPEG-encoded and sized (base64, no data: prefix),
 * from a description of the job, or from both.
 */
export async function estimateFromJpegs(imagesBase64: string[], opts: EstimateOptions): Promise<VisionResult> {
  if (imagesBase64.length === 0 && !opts.description?.trim()) throw new EstimateError('Need a photo or a description');
  if (opts.catalogue.length === 0) throw new EstimateError('Need at least one surface type');

  const client = opts.client ?? new Anthropic();
  const response = await client.beta.messages.create({
    model: opts.model ?? DEFAULT_MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM_PROMPT,
    output_config: {
      effort: 'high',
      format: { type: 'json_schema', schema: buildOutputSchema(opts.catalogue.map((c) => c.type)) },
    },
    messages: [
      {
        role: 'user',
        content: [
          ...imagesBase64.map((data) => ({
            type: 'image' as const,
            source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data },
          })),
          { type: 'text' as const, text: userPrompt(imagesBase64.length, opts.catalogue, {
              referenceObject: opts.referenceObject,
              description: opts.description,
            }),
          },
        ],
      },
    ],
  });

  if (response.stop_reason === 'refusal') {
    throw new EstimateError(`Model declined the request: ${response.stop_details?.explanation ?? 'no reason given'}`);
  }
  if (response.stop_reason === 'max_tokens') {
    throw new EstimateError('Model response was cut off before the estimate finished');
  }

  const text = response.content.find((b) => b.type === 'text');
  if (!text || text.type !== 'text') throw new EstimateError('Model returned no estimate');

  return normaliseResult(JSON.parse(text.text) as VisionResult, opts.catalogue);
}
