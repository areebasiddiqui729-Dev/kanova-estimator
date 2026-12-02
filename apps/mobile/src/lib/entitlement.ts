import { friendlyError } from './errors';
import { supabase } from './supabase';

/** What the business may do right now — computed by the database (get_entitlement). */
export interface Entitlement {
  subscribed: boolean;
  status: 'trial' | 'active' | 'past_due' | 'canceled';
  expires_at: string | null;
  quotes_used: number;
  quote_limit: number;
  estimates_used: number;
  estimate_limit: number;
  price_label: string;
  activation_requested: boolean;
}

/** Thrown when the trial is used up; screens respond by opening the paywall. */
export class PaywallError extends Error {
  override name = 'PaywallError';
}

export async function fetchEntitlement(): Promise<Entitlement | null> {
  const { data, error } = await supabase.rpc('get_entitlement');
  if (error) throw friendlyError(error, 'check your plan');
  return (data as Entitlement | null) ?? null;
}

export async function requestActivation(businessId: string): Promise<void> {
  const { error } = await supabase.from('subscription_requests').insert({ business_id: businessId });
  if (error) throw friendlyError(error, 'send your request');
}

export function freeQuotesLeft(e: Entitlement): number {
  return Math.max(0, e.quote_limit - e.quotes_used);
}

/** True when a trial business can't start another quote. */
export function trialUsedUp(e: Entitlement): boolean {
  return !e.subscribed && (e.quotes_used >= e.quote_limit || e.estimates_used >= e.estimate_limit);
}
