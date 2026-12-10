begin;

-- Los anuncios vinculados existentes y el guardado desde Productos siguen siendo ofertas.
alter table public.announcements
  add column requires_discount boolean not null default true,
  drop constraint announcements_check2,
  add constraint announcements_published_content check (
    status <> 'published' or (starts_at is not null and (offer_linked or image_url is not null))
  );

alter policy announcement_public_read on public.announcements
  using (
    status = 'published' and starts_at <= now() and (ends_at is null or ends_at > now())
    and (not offer_linked or exists (
      select 1 from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = variant_id and p.active and v.active
        and (not requires_discount or v.compare_at_price > v.retail_price)
        and public.variant_available(v.id) >= 1
    ))
  );

create or replace function public.next_announcement(p_seen uuid[])
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'title', a.title, 'body', a.body, 'image', coalesce(a.image_url, p.image_url),
    'label', case
      when a.offer_linked and a.destination is null and a.button_label in ('Ver producto', 'Ver oferta')
        then case when v.compare_at_price > v.retail_price then 'Ver oferta' else 'Ver producto' end
      else a.button_label
    end,
    'destination', coalesce(a.destination, '/producto/' || p.slug || '?presentacion=' || v.id),
    'price', v.retail_price, 'compareAt', v.compare_at_price, 'endsAt', a.ends_at
  )
  from public.announcements a
  left join public.product_variants v on v.id = a.variant_id
  left join public.products p on p.id = v.product_id
  where a.status = 'published' and a.starts_at <= now() and (a.ends_at is null or a.ends_at > now())
    and (not a.offer_linked or (
      p.active and v.active and (not a.requires_discount or v.compare_at_price > v.retail_price)
      and public.variant_available(v.id) >= 1
    ))
    and a.id <> all(p_seen)
    and not exists (
      select 1 from public.announcement_views seen
      where seen.user_id = (select auth.uid()) and seen.announcement_id = a.id
    )
  order by (a.offer_linked and coalesce(v.compare_at_price > v.retail_price, false)) desc,
    a.created_at desc, a.id desc
  limit 1;
$$;

commit;
