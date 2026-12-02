-- Job completion (actual time, for calibration), invoices, saved customers and a business logo.

-- 1. Quotes: job done + actual hours, invoice number, link to a saved customer.
alter table public.quotes
  add column completed_at timestamptz,
  add column actual_hours numeric(8, 2) check (actual_hours is null or actual_hours > 0),
  add column invoice_number bigint,
  add column invoiced_at timestamptz,
  add column customer_id uuid;

alter table public.quotes add constraint quotes_business_invoice_key unique (business_id, invoice_number);

-- 2. Businesses: logo printed on quotes (a small JPEG data URL, resized on the phone), invoice counter.
alter table public.businesses
  add column logo text check (logo is null or (logo like 'data:image/%' and length(logo) <= 400000)),
  add column invoice_counter bigint not null default 0;

-- 3. Saved customers.
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  name text not null check (length(trim(name)) > 0),
  phone text,
  email text,
  address text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customers_business_name_idx on public.customers (business_id, name);
create trigger customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

alter table public.quotes
  add constraint quotes_customer_fk foreign key (customer_id) references public.customers on delete set null;
create index quotes_customer_idx on public.quotes (customer_id) where customer_id is not null;

alter table public.customers enable row level security;
create policy "members read customers" on public.customers
  for select to authenticated using (public.is_member(business_id));
create policy "members create customers" on public.customers
  for insert to authenticated with check (public.is_member(business_id));
create policy "members update customers" on public.customers
  for update to authenticated using (public.is_member(business_id)) with check (public.is_member(business_id));
create policy "members delete customers" on public.customers
  for delete to authenticated using (public.is_member(business_id));

revoke update on public.customers from anon, authenticated;
grant update (name, phone, email, address, notes) on public.customers to authenticated;

-- 4. Column rights. Inserts are now limited to the columns the app sends, so invoice numbers,
--    completion and quote numbers can't be set by a client on insert.
revoke insert on public.quotes from anon, authenticated;
grant insert (business_id, title, customer_name, customer_phone, customer_email, customer_id, surfaces, quote, total, status)
  on public.quotes to authenticated;
grant update (completed_at, actual_hours, customer_id) on public.quotes to authenticated;
grant update (logo) on public.businesses to authenticated;

-- 5. Invoices: numbered per business, only for accepted quotes. Calling it again returns the same number.
create function public.create_invoice(target_quote uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  q record;
  n bigint;
begin
  select id, business_id, status, invoice_number into q from public.quotes where id = target_quote for update;
  if not found or not public.is_member(q.business_id) then
    raise exception 'Quote not found';
  end if;
  if q.invoice_number is not null then
    return q.invoice_number;
  end if;
  if q.status <> 'accepted' then
    raise exception 'Only accepted quotes can be invoiced';
  end if;
  update public.businesses set invoice_counter = invoice_counter + 1
  where id = q.business_id
  returning invoice_counter into n;
  update public.quotes set invoice_number = n, invoiced_at = now() where id = q.id;
  return n;
end;
$$;
revoke execute on function public.create_invoice(uuid) from public, anon;
grant execute on function public.create_invoice(uuid) to authenticated;
