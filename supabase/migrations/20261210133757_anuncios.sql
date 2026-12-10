begin;

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid references public.product_variants(id) on delete set null,
  offer_linked boolean not null default false check (offer_linked or variant_id is null),
  title text not null check (length(trim(title)) between 1 and 120),
  body text not null default '' check (length(body) <= 400),
  image_url text,
  button_label text not null default 'Ver oferta' check (length(trim(button_label)) between 1 and 40),
  destination text check (destination ~ '^(/($|[^/])|https://[^/])' and destination !~ '[[:cntrl:]]'
    and strpos(destination, chr(92)) = 0 and length(destination) <= 2048),
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'published', 'paused', 'archived')),
  created_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (status <> 'published' or (
    starts_at is not null and (offer_linked or (destination is not null and image_url is not null))
  ))
);

create index announcements_variant_idx on public.announcements (variant_id);
create index announcements_published_idx on public.announcements (created_at desc, id desc) where status = 'published';

create table public.announcement_views (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  primary key (user_id, announcement_id)
);

create index announcement_views_announcement_idx on public.announcement_views (announcement_id);
alter table public.announcements enable row level security;
alter table public.announcement_views enable row level security;
revoke all on public.announcements, public.announcement_views from public, anon, authenticated;
grant select on public.announcements to anon, authenticated;
grant insert, update on public.announcements to authenticated;
grant select, insert on public.announcement_views to authenticated;
grant select on public.announcement_views to anon;

create policy announcement_admin_read on public.announcements for select to authenticated
  using ((select public.has_permission('gestionar_productos')));
create policy announcement_admin_insert on public.announcements for insert to authenticated
  with check ((select public.has_permission('gestionar_productos')));
create policy announcement_admin_update on public.announcements for update to authenticated
  using ((select public.has_permission('gestionar_productos')))
  with check ((select public.has_permission('gestionar_productos')));

create policy announcement_public_read on public.announcements for select to anon, authenticated
  using (
    status = 'published' and starts_at <= now() and (ends_at is null or ends_at > now())
    and (not offer_linked or exists (
      select 1 from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = variant_id and p.active and v.active and v.compare_at_price > v.retail_price
        and public.variant_available(v.id) >= 1
    ))
  );

create policy announcement_views_read on public.announcement_views for select to authenticated
  using ((select auth.uid()) = user_id);
create policy announcement_views_insert on public.announcement_views for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- Conserva el guardado idempotente de producto e inventario en la misma transacción.
create function public.save_product_with_announcement(p_product jsonb, p_request uuid, p_sku text)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  v_product uuid;
  v_variant uuid;
  v_title text;
begin
  v_product := public.save_product_with_inventory(
    p_product || jsonb_build_object('announcement_sku', p_sku), p_request
  );
  if exists (select 1 from public.announcements where id = p_request) then
    return v_product;
  end if;
  select v.id, p.name into v_variant, v_title
  from public.product_variants v join public.products p on p.id = v.product_id
  where v.product_id = v_product and v.sku = p_sku and p.active and v.active
    and v.compare_at_price > v.retail_price;
  if not found then
    raise exception 'invalid_announcement_offer' using errcode = '22023';
  end if;
  insert into public.announcements (id, variant_id, offer_linked, title, image_url, starts_at, status)
  values (p_request, v_variant, true, left(v_title, 120), null, now(), 'published');
  return v_product;
end;
$$;
revoke execute on function public.save_product_with_announcement(jsonb, uuid, text) from public, anon;
grant execute on function public.save_product_with_announcement(jsonb, uuid, text) to authenticated;

-- Repite la elegibilidad para que la vista pública sea igual con una sesión administrativa.
create function public.next_announcement(p_seen uuid[])
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'title', a.title, 'body', a.body, 'image', coalesce(a.image_url, p.image_url),
    'label', a.button_label, 'destination', coalesce(a.destination, '/producto/' || p.slug || '?presentacion=' || v.id),
    'price', v.retail_price, 'compareAt', v.compare_at_price, 'endsAt', a.ends_at
  )
  from public.announcements a
  left join public.product_variants v on v.id = a.variant_id
  left join public.products p on p.id = v.product_id
  where a.status = 'published' and a.starts_at <= now() and (a.ends_at is null or a.ends_at > now())
    and (not a.offer_linked or (
      p.active and v.active and v.compare_at_price > v.retail_price and public.variant_available(v.id) >= 1
    ))
    and a.id <> all(p_seen)
    and not exists (
      select 1 from public.announcement_views seen
      where seen.user_id = (select auth.uid()) and seen.announcement_id = a.id
    )
  order by a.created_at desc, a.id desc
  limit 1;
$$;
revoke execute on function public.next_announcement(uuid[]) from public, anon, authenticated;
grant execute on function public.next_announcement(uuid[]) to anon, authenticated;

commit;
