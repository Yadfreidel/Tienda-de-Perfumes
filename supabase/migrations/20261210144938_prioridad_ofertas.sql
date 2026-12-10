begin;

-- Prioriza las ofertas del catalogo que el visitante aun no ha visto.
create or replace function public.next_announcement(p_seen uuid[])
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
  order by a.offer_linked desc, a.created_at desc, a.id desc
  limit 1;
$$;

commit;
