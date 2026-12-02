-- Multi-tenant core: businesses, their members, rate cards, quotes, and a log of raw AI estimates.
-- Every business-owned row is protected by row-level security via public.is_member().

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  abn text,
  phone text,
  email text,
  address text,
  quote_valid_days integer not null default 30 check (quote_valid_days between 1 and 365),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.business_members (
  business_id uuid not null references public.businesses on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);
create index business_members_user_id_idx on public.business_members (user_id);

-- The pricing engine's RateCard, stored as-is so the app and estimate function share one definition.
create table public.rate_cards (
  business_id uuid primary key references public.businesses on delete cascade,
  card jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  quote_number bigint generated always as identity,
  business_id uuid not null references public.businesses on delete cascade,
  created_by uuid not null default auth.uid() references auth.users,
  title text not null,
  customer_name text,
  customer_phone text,
  customer_email text,
  -- Final surfaces after the user's edits, each with the AI's original estimate attached.
  surfaces jsonb not null,
  quote jsonb not null,
  total numeric(12, 2) not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index quotes_business_created_idx on public.quotes (business_id, created_at desc);

-- Raw AI output for every estimate request: the baseline for measuring and improving accuracy.
create table public.estimates (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  created_by uuid not null default auth.uid() references auth.users,
  photo_count integer not null,
  model text not null,
  duration_ms integer not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);
create index estimates_business_created_idx on public.estimates (business_id, created_at desc);

-- updated_at maintenance
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger businesses_updated_at before update on public.businesses
  for each row execute function public.set_updated_at();
create trigger rate_cards_updated_at before update on public.rate_cards
  for each row execute function public.set_updated_at();
create trigger quotes_updated_at before update on public.quotes
  for each row execute function public.set_updated_at();

-- Membership check used by every policy. security definer so policies on business_members don't recurse.
create function public.is_member(target_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = target_business and m.user_id = (select auth.uid())
  );
$$;

alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.rate_cards enable row level security;
alter table public.quotes enable row level security;
alter table public.estimates enable row level security;

create policy "members read their business" on public.businesses
  for select to authenticated using (public.is_member(id));
create policy "members update their business" on public.businesses
  for update to authenticated using (public.is_member(id)) with check (public.is_member(id));

create policy "users read their memberships" on public.business_members
  for select to authenticated using (user_id = (select auth.uid()));

create policy "members read rate card" on public.rate_cards
  for select to authenticated using (public.is_member(business_id));
create policy "members update rate card" on public.rate_cards
  for update to authenticated using (public.is_member(business_id)) with check (public.is_member(business_id));

create policy "members read quotes" on public.quotes
  for select to authenticated using (public.is_member(business_id));
create policy "members create quotes" on public.quotes
  for insert to authenticated with check (public.is_member(business_id) and created_by = (select auth.uid()));
create policy "members update quotes" on public.quotes
  for update to authenticated using (public.is_member(business_id)) with check (public.is_member(business_id));
create policy "members delete quotes" on public.quotes
  for delete to authenticated using (public.is_member(business_id));

create policy "members read estimates" on public.estimates
  for select to authenticated using (public.is_member(business_id));
create policy "members log estimates" on public.estimates
  for insert to authenticated with check (public.is_member(business_id) and created_by = (select auth.uid()));

-- Onboarding: creates a business owned by the caller, with a starter rate card. One business per user for now.
create function public.create_business(business_name text, starter_card jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in';
  end if;
  if exists (select 1 from public.business_members where user_id = (select auth.uid())) then
    raise exception 'This account already has a business';
  end if;
  insert into public.businesses (name) values (business_name) returning id into new_id;
  insert into public.business_members (business_id, user_id, role) values (new_id, (select auth.uid()), 'owner');
  insert into public.rate_cards (business_id, card) values (new_id, starter_card);
  return new_id;
end;
$$;
revoke execute on function public.create_business(text, jsonb) from public, anon;
grant execute on function public.create_business(text, jsonb) to authenticated;
revoke execute on function public.is_member(uuid) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;
