// Estimate Edge Function: photos (base64 JPEG, already resized on the phone) → structured surface estimates,
// using the caller's business rate card. Every raw result is logged for accuracy measurement.
import Anthropic from '@anthropic-ai/sdk';
import { withSupabase } from 'npm:@supabase/server@1';
import type { RateCard } from '../_shared/kanova/pricing/types.ts';
import { DEFAULT_MODEL, EstimateError, estimateFromJpegs } from '../_shared/kanova/vision/core.ts';
import { MAX_DESCRIPTION_CHARS } from '../_shared/kanova/vision/prompt.ts';
import { catalogueFromRateCard } from '../_shared/kanova/vision/schema.ts';

const MAX_PHOTOS = 10;
/** ~1568 px JPEGs are well under 1 MB of base64 each; anything far larger wasn't prepared by the app. */
const MAX_PHOTO_BASE64_CHARS = 3_000_000;

const UNREADABLE_PHOTOS = "We couldn't get an estimate from these photos. Try clearer photos of the surfaces, then tap Get quote again.";
const SERVICE_DOWN = "Photo estimates aren't working right now. This is a problem on our side, not your photos. Please try again later.";

const anthropic = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') });
const model = Deno.env.get('ESTIMATOR_MODEL') || DEFAULT_MODEL;

const error = (status: number, message: string, code?: string) =>
  Response.json({ error: message, ...(code && { code }) }, { status });

interface Entitlement {
  subscribed: boolean;
  quotes_used: number;
  quote_limit: number;
  estimates_used: number;
  estimate_limit: number;
  estimates_today: number;
  daily_estimate_limit: number;
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return error(405, 'Use POST');

    const body = (await req.json().catch(() => null)) as { photos?: unknown; reference?: unknown; description?: unknown } | null;
    const photos = body?.photos ?? [];
    const referenceObject = body?.reference === true;
    const description = typeof body?.description === 'string' ? body.description.trim() : '';
    if (!Array.isArray(photos) || !photos.every((p) => typeof p === 'string')) {
      return error(400, 'Expected { photos: string[] } of base64 JPEGs');
    }
    if (photos.length === 0 && !description) {
      return error(400, 'Add a photo or describe the job, then tap Get quote.');
    }
    if (description.length > MAX_DESCRIPTION_CHARS) {
      return error(400, `Keep the description under ${MAX_DESCRIPTION_CHARS} characters.`);
    }
    if (photos.length > MAX_PHOTOS) return error(400, `At most ${MAX_PHOTOS} photos per estimate`);
    if (photos.some((p) => p.length > MAX_PHOTO_BASE64_CHARS)) return error(413, 'A photo is too large');

    // RLS-scoped client: these queries only ever see the caller's own business.
    const { data: membership } = await ctx.supabase.from('business_members').select('business_id').limit(1).maybeSingle();
    if (!membership) return error(403, 'Set up your business before estimating');

    // Trial limits are checked before spending anything on the AI call.
    const { data: entitlement } = await ctx.supabase.rpc('get_entitlement');
    const e = entitlement as Entitlement | null;
    if (!e) return error(500, 'Could not check your plan');
    if (!e.subscribed) {
      if (e.quotes_used >= e.quote_limit) {
        return error(402, 'Your free quotes are used up. Subscribe to keep quoting.', 'FREE_QUOTES_USED');
      }
      if (e.estimates_used >= e.estimate_limit) {
        return error(402, 'Your free photo estimates are used up. Subscribe to keep quoting.', 'TRIAL_ESTIMATES_USED');
      }
    }
    if (e.estimates_today >= e.daily_estimate_limit) {
      return error(429, `Daily limit of ${e.daily_estimate_limit} photo estimates reached. It resets at midnight.`, 'DAILY_LIMIT');
    }

    const { data: rateCard } = await ctx.supabase
      .from('rate_cards')
      .select('card')
      .eq('business_id', membership.business_id)
      .single();
    if (!rateCard) return error(500, 'No price list found for this business');

    const catalogue = catalogueFromRateCard(rateCard.card as RateCard);
    if (catalogue.length === 0) return error(422, 'Add at least one service to your price list in Settings first.');

    const started = Date.now();
    try {
      const result = await estimateFromJpegs(photos as string[], {
        catalogue,
        client: anthropic,
        model,
        referenceObject,
        description,
      });
      const { error: logError } = await ctx.supabase.from('estimates').insert({
        business_id: membership.business_id,
        photo_count: photos.length,
        model,
        duration_ms: Date.now() - started,
        result,
      });
      if (logError) console.error('estimate log failed', logError.message);
      return Response.json(result);
    } catch (e) {
      console.error('estimate failed', e);
      return failure(e);
    }
  }),
};

/** Maps an estimate failure to something the customer can act on. The real cause stays in the function logs. */
function failure(e: unknown): Response {
  if (e instanceof EstimateError) return error(422, UNREADABLE_PHOTOS, 'UNREADABLE_PHOTOS');
  if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError) {
    return error(503, 'The estimate service is busy. Wait a minute, then tap Get quote again.', 'BUSY');
  }
  if (e instanceof Anthropic.APIConnectionError) {
    return error(503, "We couldn't reach the estimate service. Wait a minute, then tap Get quote again.", 'BUSY');
  }
  if (e instanceof Anthropic.BadRequestError && /image/i.test(e.message) && !/credit/i.test(e.message)) {
    return error(422, 'One of the photos could not be read. Remove it, add a new one and try again.', 'BAD_PHOTO');
  }
  // Includes a dead API key or empty credit balance: nothing the customer can fix, and retrying won't help.
  if (e instanceof Anthropic.APIError) {
    return error(502, SERVICE_DOWN, 'SERVICE_DOWN');
  }
  return error(502, 'Something went wrong on our side. Your photos are still here, so tap Get quote to try again.', 'UNKNOWN');
}
