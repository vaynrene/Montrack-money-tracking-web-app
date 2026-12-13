begin;

create table public.categories (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  archived boolean not null default false,
  primary key (owner_id, label)
);

create table public.expenses (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  purchased_on date not null check (purchased_on between date '1900-01-01' and date '9999-12-31'),
  centavos bigint not null check (centavos between 1 and 999999999999),
  description text not null check (char_length(btrim(description)) between 1 and 120),
  category text,
  note text not null default '' check (char_length(note) <= 500),
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (owner_id, category) references public.categories (owner_id, label)
);

create index expenses_owner_id_idx on public.expenses (owner_id, id);
create index expenses_owner_period_idx on public.expenses (owner_id, purchased_on);
create index expenses_owner_category_idx on public.expenses (owner_id, category);

alter table public.categories enable row level security;
alter table public.expenses enable row level security;

create policy categories_read on public.categories for select to authenticated
  using (owner_id = (select auth.uid()));
create policy categories_add on public.categories for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy categories_edit on public.categories for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy categories_delete on public.categories for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy expenses_read on public.expenses for select to authenticated
  using (owner_id = (select auth.uid()));
create policy expenses_add on public.expenses for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy expenses_edit on public.expenses for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy expenses_delete on public.expenses for delete to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.categories, public.expenses from public, anon, authenticated;
grant select, delete on public.categories, public.expenses to authenticated;
grant insert (label), update (archived) on public.categories to authenticated;
grant insert (id, purchased_on, centavos, description, category, note) on public.expenses to authenticated;
grant update (purchased_on, centavos, description, category, note) on public.expenses to authenticated;

create function public.revise_montrack_expense()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.revise_montrack_expense() from public, anon, authenticated;

create trigger revise_montrack_expense
  before update on public.expenses
  for each row execute function public.revise_montrack_expense();

create function public.seed_montrack_categories()
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.categories (label)
  values ('Food & Drinks'), ('Transport'), ('Groceries'), ('Shopping'), ('Bills'), ('Other')
  on conflict (owner_id, label) do nothing;
$$;

revoke execute on function public.seed_montrack_categories() from public, anon;
grant execute on function public.seed_montrack_categories() to authenticated;

commit;
