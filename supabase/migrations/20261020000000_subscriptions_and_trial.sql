-- Free trial + subscriptions. Provider-agnostic: Google Play / RevenueCat / Stripe / manual activation all
-- end up setting the same three columns on businesses. Limits and price live in plan_settings so they can be
-- changed without an app release.

-- 1. Plan settings (single row).
create table public.plan_settings (
  id boolean primary key default true check (id),
  free_quote_limit integer not null default 2 check (free_quote_limit >= 0),
  trial_estimate_limit integer not null default 10 check (trial_estimate_limit >= 0),
  price_label text not null default 'A$49 / month (inc. GST)'
);
insert into public.plan_settings default values;

alter table public.plan_settings enable row level security;
create policy "signed-in users read plan" on public.plan_settings for select to authenticated using (true);
revoke insert, update, delete on public.plan_settings from anon, authenticated;

-- 2. Subscription state per business. Not in the client update grants, so only the server can change it.
alter table public.businesses
  add column subscription_status text not null default 'trial'
    check (subscription_status in ('trial', 'active', 'past_due', 'canceled')),
  add column subscription_source text
    check (subscription_source in ('manual', 'google_play', 'app_store', 'stripe')),
  add column subscription_expires_at timestamptz;

-- Businesses that exist before this migration are the pilot: keep them unrestricted.
update public.businesses set subscription_status = 'active', subscription_source = 'manual';

create function public.is_subscribed(target_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.businesses b
    where b.id = target_business
      and b.subscription_status = 'active'
      and (b.subscription_expires_at is null or b.subscription_expires_at > now())
  );
$$;
revoke execute on function public.is_subscribed(uuid) from public, anon;
grant execute on function public.is_subscribed(uuid) to authenticated;

-- 3. Activation requests: the paywall's "Subscribe" until in-app billing is connected.
create table public.subscription_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  requested_by uuid not null default auth.uid() references auth.users,
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
create index subscription_requests_open_idx on public.subscription_requests (created_at) where handled_at is null;

alter table public.subscription_requests enable row level security;
create policy "members read requests" on public.subscription_requests
  for select to authenticated using (public.is_member(business_id));
create policy "members create requests" on public.subscription_requests
  for insert to authenticated with check (public.is_member(business_id) and requested_by = (select auth.uid()));
revoke update, delete on public.subscription_requests from anon, authenticated;

-- 4. What the caller's business may do right now. Used by the app (banners, paywall) and the estimate function.
create function public.get_entitlement() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'subscribed', public.is_subscribed(b.id),
    'status', b.subscription_status,
    'expires_at', b.subscription_expires_at,
    'quotes_used', b.quote_counter,
    'quote_limit', p.free_quote_limit,
    'estimates_used', (select count(*) from public.estimates e where e.business_id = b.id),
    'estimate_limit', p.trial_estimate_limit,
    'price_label', p.price_label,
    'activation_requested', exists (
      select 1 from public.subscription_requests r where r.business_id = b.id and r.handled_at is null
    )
  )
  from public.business_members m
  join public.businesses b on b.id = m.business_id
  cross join public.plan_settings p
  where m.user_id = (select auth.uid())
  limit 1;
$$;
revoke execute on function public.get_entitlement() from public, anon;
grant execute on function public.get_entitlement() to authenticated;

-- 5. Enforce the free-quote limit where quote numbers are assigned: lock the business row, check, then count.
--    Lifetime count (quote_counter never goes down), so deleting quotes doesn't reset the trial.
create or replace function public.assign_quote_number() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  used bigint;
  quote_limit integer;
begin
  select quote_counter into used from public.businesses where id = new.business_id for update;
  if not found then
    raise exception 'Unknown business %', new.business_id;
  end if;

  if not public.is_subscribed(new.business_id) then
    select free_quote_limit into quote_limit from public.plan_settings;
    if used >= quote_limit then
      raise exception 'Your free quotes are used up. Subscribe to keep quoting.' using errcode = 'KQ001';
    end if;
  end if;

  update public.businesses set quote_counter = quote_counter + 1
  where id = new.business_id
  returning quote_counter into new.quote_number;
  return new;
end;
$$;
