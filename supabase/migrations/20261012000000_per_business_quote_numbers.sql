-- Quote numbers restart at 1 for each business (were one global sequence shared by all businesses),
-- and clients can only update the columns they're meant to edit.

-- 1. Per-business counter, incremented under the business row's lock so concurrent saves can't collide.
alter table public.businesses add column quote_counter bigint not null default 0;

alter table public.quotes alter column quote_number drop identity;

-- Renumber existing quotes per business in creation order and seed each counter.
with numbered as (
  select id, row_number() over (partition by business_id order by created_at, id) as n
  from public.quotes
)
update public.quotes q set quote_number = numbered.n from numbered where q.id = numbered.id;

update public.businesses b
set quote_counter = coalesce((select max(q.quote_number) from public.quotes q where q.business_id = b.id), 0);

alter table public.quotes add constraint quotes_business_number_key unique (business_id, quote_number);

create function public.assign_quote_number() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.businesses
  set quote_counter = quote_counter + 1
  where id = new.business_id
  returning quote_counter into new.quote_number;
  if new.quote_number is null then
    raise exception 'Unknown business %', new.business_id;
  end if;
  return new;
end;
$$;
revoke execute on function public.assign_quote_number() from public, anon, authenticated;

-- Always overrides any client-supplied number.
create trigger quotes_assign_number before insert on public.quotes
  for each row execute function public.assign_quote_number();

-- 2. Column-level update rights. RLS decides which rows; these grants decide which columns.
revoke update on public.businesses from anon, authenticated;
grant update (name, abn, phone, email, address, quote_valid_days) on public.businesses to authenticated;

revoke update on public.quotes from anon, authenticated;
grant update (title, customer_name, customer_phone, customer_email, surfaces, quote, total, status)
  on public.quotes to authenticated;

revoke update on public.rate_cards from anon, authenticated;
grant update (card) on public.rate_cards to authenticated;

-- Estimates are an append-only log.
revoke update, delete on public.estimates from anon, authenticated;
