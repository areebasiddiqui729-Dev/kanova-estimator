import type { RateCard } from '@kanova/pricing';
import { catalogueFromRateCard, type SurfaceTypeInfo } from '@kanova/vision/schema';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fetchEntitlement, type Entitlement } from './entitlement';
import { friendlyError } from './errors';
import { supabase } from './supabase';

export interface Business {
  id: string;
  name: string;
  abn: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  quote_valid_days: number;
  /** Logo printed on quotes and invoices: a small JPEG data URL. */
  logo: string | null;
}

export type BusinessDetails = Omit<Business, 'id' | 'logo'>;

type Status = 'loading' | 'signed-out' | 'no-business' | 'ready' | 'error';

interface BusinessContextValue {
  status: Status;
  session: Session | null;
  business: Business | null;
  card: RateCard | null;
  catalogue: SurfaceTypeInfo[];
  /** Null until loaded, or if it couldn't be loaded (the server still enforces limits). */
  entitlement: Entitlement | null;
  refreshEntitlement: () => Promise<void>;
  reload: () => Promise<void>;
  saveDetails: (details: BusinessDetails) => Promise<void>;
  saveCard: (card: RateCard) => Promise<void>;
  saveLogo: (logo: string | null) => Promise<void>;
}

const BusinessContext = createContext<BusinessContextValue | null>(null);

export function BusinessProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [business, setBusiness] = useState<Business | null>(null);
  const [card, setCard] = useState<RateCard | null>(null);
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [status, setStatus] = useState<Status>('loading');

  const refreshEntitlement = useCallback(async () => {
    try {
      setEntitlement(await fetchEntitlement());
    } catch {
      // Keep the last known value; limits are enforced server-side regardless.
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionLoaded(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;

  const reload = useCallback(async () => {
    if (!userId) {
      setBusiness(null);
      setCard(null);
      setStatus('signed-out');
      return;
    }
    setStatus('loading');
    const { data: membership, error } = await supabase
      .from('business_members')
      .select('business_id')
      .limit(1)
      .maybeSingle();
    if (error) {
      setStatus('error');
      return;
    }
    if (!membership) {
      setStatus('no-business');
      return;
    }
    const [b, rc] = await Promise.all([
      supabase.from('businesses').select('*').eq('id', membership.business_id).single(),
      supabase.from('rate_cards').select('card').eq('business_id', membership.business_id).single(),
    ]);
    if (b.error || rc.error) {
      setStatus('error');
      return;
    }
    setBusiness(b.data as Business);
    setCard(rc.data.card as RateCard);
    await refreshEntitlement();
    setStatus('ready');
  }, [userId, refreshEntitlement]);

  useEffect(() => {
    if (sessionLoaded) void reload();
  }, [sessionLoaded, reload]);

  const saveDetails = useCallback(
    async (details: BusinessDetails) => {
      if (!business) return;
      const { data, error } = await supabase.from('businesses').update(details).eq('id', business.id).select().single();
      if (error) throw friendlyError(error, 'save your business details');
      setBusiness(data as Business);
    },
    [business],
  );

  const saveCard = useCallback(
    async (next: RateCard) => {
      if (!business) return;
      const { error } = await supabase.from('rate_cards').update({ card: next }).eq('business_id', business.id);
      if (error) throw friendlyError(error, 'save your price list');
      setCard(next);
    },
    [business],
  );

  const saveLogo = useCallback(
    async (logo: string | null) => {
      if (!business) return;
      const { error } = await supabase.from('businesses').update({ logo }).eq('id', business.id);
      if (error) throw friendlyError(error, 'save your logo');
      setBusiness({ ...business, logo });
    },
    [business],
  );

  const catalogue = useMemo(() => (card ? catalogueFromRateCard(card) : []), [card]);

  return (
    <BusinessContext.Provider
      value={{ status, session, business, card, catalogue, entitlement, refreshEntitlement, reload, saveDetails, saveCard, saveLogo }}
    >
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness(): BusinessContextValue {
  const ctx = useContext(BusinessContext);
  if (!ctx) throw new Error('useBusiness must be used inside BusinessProvider');
  return ctx;
}

/** For screens that only render once a business is loaded. */
export function useReadyBusiness() {
  const ctx = useBusiness();
  if (!ctx.business || !ctx.card) throw new Error('Business not loaded');
  return { ...ctx, business: ctx.business, card: ctx.card };
}
