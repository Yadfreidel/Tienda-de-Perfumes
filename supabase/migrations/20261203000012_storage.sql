-- 012 · Storage
-- public-assets: fotos de productos, logo, favicon, portada (lectura pública).
-- private-docs: importaciones y documentos internos (solo administración).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('public-assets', 'public-assets', true, 5242880,
    array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'image/x-icon', 'image/vnd.microsoft.icon']),
  ('private-docs', 'private-docs', false, 20971520, null)
on conflict (id) do nothing;

create policy "public_assets_read" on storage.objects for select
  using (bucket_id = 'public-assets');

create policy "public_assets_write" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'public-assets'
    and (public.has_permission('gestionar_productos') or public.has_permission('gestionar_tienda'))
  );

create policy "public_assets_update" on storage.objects for update to authenticated
  using (
    bucket_id = 'public-assets'
    and (public.has_permission('gestionar_productos') or public.has_permission('gestionar_tienda'))
  );

create policy "public_assets_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'public-assets'
    and (public.has_permission('gestionar_productos') or public.has_permission('gestionar_tienda'))
  );

create policy "private_docs_all" on storage.objects for all to authenticated
  using (bucket_id = 'private-docs' and public.is_admin())
  with check (bucket_id = 'private-docs' and public.is_admin());
