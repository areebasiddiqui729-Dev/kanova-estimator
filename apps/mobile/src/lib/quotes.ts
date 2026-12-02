import type { Quote } from '@kanova/pricing';
import type { VisionResult } from '@kanova/vision/schema';
import { FunctionsHttpError } from '@supabase/supabase-js';
import type { DraftSurface } from './draft';
import { PaywallError } from './entitlement';
import { friendlyError } from './errors';
import { supabase } from './supabase';

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'declined';

export interface Customer {
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
}

export interface QuoteRow extends Customer {
  id: string;
  quote_number: number;
  title: string;
  /** Final surfaces after edits, each with the AI's original estimate attached. */
  surfaces: DraftSurface[];
  quote: Quote;
  total: number;
  status: QuoteStatus;
  created_at: string;
  customer_id: string | null;
  /** Set when the job is marked done; actual_hours is the time it really took. */
  completed_at: string | null;
  actual_hours: number | null;
  invoice_number: number | null;
  invoiced_at: string | null;
}

const COLUMNS =
  'id, quote_number, title, customer_name, customer_phone, customer_email, customer_id, surfaces, quote, total, status, created_at, completed_at, actual_hours, invoice_number, invoiced_at';

const ESTIMATE_FAILED = "Something went wrong on our side. Your photos are still here, so tap Get quote to try again.";

export async function requestEstimate(
  photosBase64: string[],
  opts: { reference?: boolean; description?: string } = {},
): Promise<VisionResult> {
  const description = opts.description?.trim();
  const { data, error } = await supabase.functions.invoke<VisionResult>('estimate', {
    body: { photos: photosBase64, ...(opts.reference && { reference: true }), ...(description && { description }) },
  });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const { status } = error.context;
      if (status === 401) throw new Error('Your sign-in has expired. Sign out in Settings, then sign back in.');
      const body = (await error.context.json().catch(() => null)) as { error?: string; code?: string } | null;
      const message = body?.error ?? ESTIMATE_FAILED;
      if (status === 402) throw new PaywallError(message);
      throw new Error(message);
    }
    throw new Error("Couldn't reach the estimate service. Check your internet connection and try again.");
  }
  if (!data) throw new Error(ESTIMATE_FAILED);
  return data;
}

export async function createQuote(input: {
  businessId: string;
  title: string;
  customer: Customer;
  customerId: string | null;
  surfaces: DraftSurface[];
  quote: Quote;
}): Promise<QuoteRow> {
  const { data, error } = await supabase
    .from('quotes')
    .insert({
      business_id: input.businessId,
      title: input.title,
      ...input.customer,
      customer_id: input.customerId,
      surfaces: input.surfaces,
      quote: input.quote,
      total: input.quote.total.expected,
    })
    .select(COLUMNS)
    .single();
  // KQ001 is raised by the database when a trial business has used its free quotes.
  if (error?.code === 'KQ001') throw new PaywallError(error.message);
  if (error) throw friendlyError(error, 'save the quote');
  return normalise(data);
}

export async function listQuotes(): Promise<QuoteRow[]> {
  const { data, error } = await supabase.from('quotes').select(COLUMNS).order('created_at', { ascending: false }).limit(200);
  if (error) throw friendlyError(error, 'load your quotes');
  return data.map(normalise);
}

export async function listCustomerQuotes(customerId: string): Promise<QuoteRow[]> {
  const { data, error } = await supabase
    .from('quotes')
    .select(COLUMNS)
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });
  if (error) throw friendlyError(error, "load this customer's quotes");
  return data.map(normalise);
}

export async function getQuote(id: string): Promise<QuoteRow> {
  const { data, error } = await supabase.from('quotes').select(COLUMNS).eq('id', id).single();
  if (error) throw friendlyError(error, 'load this quote');
  return normalise(data);
}

export async function setQuoteStatus(id: string, status: QuoteStatus): Promise<void> {
  const { error } = await supabase.from('quotes').update({ status }).eq('id', id);
  if (error) throw friendlyError(error, 'update the quote');
}

/** Saves surfaces again, e.g. after measured values were added. Prices are unchanged. */
export async function saveSurfaces(id: string, surfaces: DraftSurface[]): Promise<void> {
  const { error } = await supabase.from('quotes').update({ surfaces }).eq('id', id);
  if (error) throw friendlyError(error, 'save the measurements');
}

/** Marks the job done with the time it really took; null hours clears it. */
export async function setJobDone(id: string, actualHours: number | null): Promise<{ completed_at: string | null }> {
  const completed_at = actualHours === null ? null : new Date().toISOString();
  const { error } = await supabase.from('quotes').update({ actual_hours: actualHours, completed_at }).eq('id', id);
  if (error) throw friendlyError(error, 'save the job time');
  return { completed_at };
}

/** Gives an accepted quote its invoice number (the same one if it already has it). */
export async function createInvoice(id: string): Promise<number> {
  const { data, error } = await supabase.rpc('create_invoice', { target_quote: id });
  if (error) throw friendlyError(error, 'create the invoice');
  return Number(data);
}

export async function deleteQuote(id: string): Promise<void> {
  const { error } = await supabase.from('quotes').delete().eq('id', id);
  if (error) throw friendlyError(error, 'delete the quote');
}

// numeric columns can arrive as strings depending on precision; keep the app's type honest.
function normalise(row: Record<string, unknown>): QuoteRow {
  return {
    ...(row as unknown as QuoteRow),
    total: Number(row.total),
    actual_hours: row.actual_hours == null ? null : Number(row.actual_hours),
  };
}
