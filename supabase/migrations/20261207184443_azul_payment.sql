begin;

create sequence private.azul_order_number_seq;
create table private.azul_attempts (
  id uuid primary key,
  order_id uuid not null unique references public.orders(id),
  reference text not null unique,
  phone text not null,
  amount bigint not null check (amount > 0),
  currency text not null check (currency = 'DOP'),
  merchant_id text not null,
  currency_code text not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'declined', 'cancelled')),
  rrn text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index azul_one_pending_phone on private.azul_attempts(phone) where status = 'pending';

create function public.start_azul_payment(p_payload jsonb, p_id uuid, p_amount bigint,
  p_merchant_id text, p_currency_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := p_payload #>> '{customer,phone}';
  v_order jsonb;
  v_saved public.orders;
  v_reference text;
  v_amount bigint;
  v_tax bigint;
  v_settings public.store_settings;
  v_line record;
begin
  -- Same browser attempt, or another pending card purchase for this phone.
  perform pg_advisory_xact_lock(hashtextextended('azul:id:' || p_id, 0));
  perform pg_advisory_xact_lock(hashtextextended('azul:phone:' || v_phone, 0));
  if exists (select 1 from private.azul_attempts where id = p_id) then
    return jsonb_build_object('existing', true);
  end if;
  if exists (select 1 from private.azul_attempts where phone = v_phone and status = 'pending') then
    raise exception 'payment_pending';
  end if;

  begin
    v_order := public.create_order(p_payload || '{"kind":"retail","scheduled":false}'::jsonb);
    select * into strict v_saved from public.orders where id = (v_order ->> 'id')::uuid;
    select * into strict v_settings from public.store_settings where id = 1;
    v_amount := v_saved.total * 100;
    if v_saved.currency_code <> 'DOP' or v_amount <= 0
       or (not v_settings.prices_include_tax and v_settings.tax_rate <> 0) then
      raise exception 'payment_unavailable';
    end if;
    if v_amount is distinct from p_amount then
      -- Roll back the quote, including the order, customer changes and counters.
      raise exception using errcode = 'P7001', message = 'price_changed';
    end if;
    if coalesce((p_payload ->> 'card_closed')::boolean, false) then
      update public.orders set scheduled = true where id = v_saved.id;
    end if;
    v_tax := round((v_saved.total - v_saved.total / (1 + v_settings.tax_rate / 100)) * 100);

    for v_line in
      select i.* from public.order_items i
      join public.product_variants v on v.id = i.variant_id
      where i.order_id = v_saved.id
      order by case when v.kind = 'decant' then 1 else 0 end, i.variant_id
    loop
      begin
        perform private.consume_stock(v_line.variant_id, v_line.quantity, 'adjustment',
          'azul_reservation', v_saved.id, 'otro', 'Reserva AZUL', v_saved.branch_id);
      exception when raise_exception then
        if sqlerrm <> 'insufficient_stock' then raise; end if;
        raise exception 'out_of_stock' using detail = v_line.product_name || ' ' || v_line.variant_label;
      end;
    end loop;

    update public.products p set sold_count = p.sold_count - x.qty
    from (
      select v.product_id, sum(i.quantity) qty from public.order_items i
      join public.product_variants v on v.id = i.variant_id
      where i.order_id = v_saved.id group by v.product_id
    ) x where p.id = x.product_id;

    v_reference := nextval('private.azul_order_number_seq')::text;
    insert into private.azul_attempts(id, order_id, reference, phone, amount, currency, merchant_id, currency_code)
    values (p_id, v_saved.id, v_reference, v_phone, v_amount, 'DOP', p_merchant_id, p_currency_code);
    return jsonb_build_object('reference', v_reference, 'amount', v_amount, 'tax', v_tax);
  exception when sqlstate 'P7001' then
    return jsonb_build_object('changed', v_amount);
  end;
end;
$$;

create function public.azul_payment_status(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', a.status, 'number', o.number, 'reference', a.reference,
    'amount', a.amount, 'merchantId', a.merchant_id, 'currencyCode', a.currency_code, 'currency', a.currency)
  from private.azul_attempts a join public.orders o on o.id = a.order_id where a.id = p_id;
$$;

create function public.resolve_azul_payment(p_id uuid, p_reference text, p_amount bigint,
  p_status text, p_rrn text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_attempt private.azul_attempts;
  v_movement record;
begin
  if p_status is null or p_status not in ('paid', 'declined', 'cancelled')
    or (p_status = 'paid' and coalesce(p_rrn, '') !~ '^[0-9]{1,20}$') then
    raise exception 'invalid_result';
  end if;
  select * into v_attempt from private.azul_attempts where id = p_id for update;
  if not found or v_attempt.status <> 'pending' then return; end if;
  if v_attempt.reference is distinct from p_reference or v_attempt.amount is distinct from p_amount then
    raise exception 'invalid_result';
  end if;
  update private.azul_attempts set status = p_status, rrn = p_rrn, resolved_at = now() where id = p_id;
  if p_status = 'paid' then
    -- Keep the ledger append-only. Reclassify the reservation as a sale
    -- without modifying the quantity already reserved in the lot.
    insert into public.stock_movements (branch_id, lot_id, variant_id, kind, quantity_ml, reason, ref_type, ref_id)
    select m.branch_id, m.lot_id, m.variant_id, x.kind, m.quantity_ml * x.direction,
      x.reason, x.ref_type, m.ref_id
    from public.stock_movements m
    cross join (values ('adjustment', -1, 'otro', 'azul_reclassified'), ('sale', 1, null, 'azul_order'))
      x(kind, direction, reason, ref_type)
    where m.ref_type = 'azul_reservation' and m.ref_id = v_attempt.order_id;
    update public.products p set sold_count = p.sold_count + x.qty
    from (
      select v.product_id, sum(i.quantity) qty from public.order_items i
      join public.product_variants v on v.id = i.variant_id
      where i.order_id = v_attempt.order_id group by v.product_id
    ) x where p.id = x.product_id;
    update public.orders set status = 'confirmed' where id = v_attempt.order_id;
  else
    for v_movement in
      select * from public.stock_movements where ref_type = 'azul_reservation'
        and ref_id = v_attempt.order_id order by lot_id, id
    loop
      perform private.restore_stock(v_movement.lot_id, -v_movement.quantity_ml,
        v_movement.variant_id, 'azul_release', v_attempt.order_id);
    end loop;
    update public.orders set status = 'cancelled' where id = v_attempt.order_id;
  end if;
end;
$$;

create function private.guard_azul_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from private.azul_attempts
    where order_id = old.id and (
      new.invoice_id is distinct from old.invoice_id
      or (status = 'pending' and new.status is distinct from old.status)
    )
  ) then
    raise exception 'El pedido AZUL requiere conciliación de pago y facturación externa al POS';
  end if;
  return new;
end;
$$;
create trigger orders_guard_azul before update on public.orders
for each row execute function private.guard_azul_order();

revoke all on function public.start_azul_payment(jsonb, uuid, bigint, text, text),
  public.azul_payment_status(uuid), public.resolve_azul_payment(uuid, text, bigint, text, text)
from public, anon, authenticated;
grant execute on function public.start_azul_payment(jsonb, uuid, bigint, text, text),
  public.azul_payment_status(uuid), public.resolve_azul_payment(uuid, text, bigint, text, text)
to service_role;

commit;
