begin;

alter table public.categories add column icon text
  check (icon is null or icon in (
    'other', 'food', 'coffee', 'transport', 'bag', 'bill',
    'book', 'health', 'home', 'gift', 'fitness', 'travel'
  ));

create unique index categories_owner_normalized_label_idx
  on public.categories (owner_id, lower(btrim(label)));

grant insert (icon), update (icon) on public.categories to authenticated;

commit;
