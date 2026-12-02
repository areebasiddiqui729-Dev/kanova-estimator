-- Daily AI-estimate cap for every business (subscribed included), so one account can't run up the AI bill.
-- Counted per Australian day.

alter table public.plan_settings
  add column daily_estimate_limit integer not null default 60 check (daily_estimate_limit >= 0);

create or replace function public.get_entitlement() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'subscribed', public.is_subscribed(b.id),
    'status', b.subscription_status,
    'expires_at', b.subscription_expires_at,
    'quotes_used', b.quote_counter,
    'quote_limit', p.free_quote_limit,
    'estimates_used', (select count(*) from public.estimates e where e.business_id = b.id),
    'estimate_limit', p.trial_estimate_limit,
    'estimates_today', (
      select count(*) from public.estimates e
      where e.business_id = b.id
        and e.created_at >= (date_trunc('day', now() at time zone 'Australia/Melbourne') at time zone 'Australia/Melbourne')
    ),
    'daily_estimate_limit', p.daily_estimate_limit,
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
