-- 021 · Facturación: funciones transaccionales y vistas de margen.
--
-- Todas las funciones públicas son SECURITY DEFINER y revisan el permiso del
-- usuario antes de tocar nada. Cada una corre en una sola transacción: si algo
-- falla (stock insuficiente, pago inválido…), no se guarda nada y el número de
-- factura no se consume.

-- Utilidades internas ----------------------------------------------------------------

-- Siguiente número sin saltos. El UPDATE bloquea la fila del contador hasta el
-- final de la transacción: dos ventas simultáneas esperan su turno.
create or replace function private.next_document_number(p_branch uuid, p_type text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_code text;
begin
  update public.document_counters
  set last_value = last_value + 1
  where branch_id = p_branch and doc_type = p_type
  returning prefix || lpad(last_value::text, 6, '0') into v_code;
  if v_code is null then
    raise exception 'La sucursal no tiene numeración configurada' using errcode = '22023';
  end if;
  return v_code;
end;
$$;

-- Caja abierta del usuario en la sucursal (o null).
create or replace function private.open_session_of(p_user uuid, p_branch uuid)
returns uuid
language sql
stable
set search_path = ''
as $$
  select id from public.cash_sessions
  where opened_by = p_user and branch_id = p_branch and status = 'open';
$$;

-- Precio por unidad: detalle o escala mayorista según la cantidad.
create or replace function private.variant_price(p_variant uuid, p_quantity numeric, p_list text)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(
    case when p_list = 'wholesale' then (
      select t.unit_price from public.price_tiers t
      where t.variant_id = p_variant and t.active and t.min_qty <= p_quantity
        and (t.max_qty is null or p_quantity <= t.max_qty)
      order by t.min_qty desc
      limit 1
    ) end,
    (select v.retail_price from public.product_variants v where v.id = p_variant)
  );
$$;

-- Resumen de una caja calculado de los pagos y facturas registrados.
create or replace function private.session_report(p_session uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with s as (
    select * from public.cash_sessions where id = p_session
  ), pay as (
    select
      coalesce(sum(amount) filter (where kind = 'payment' and method = 'cash'), 0) as cash,
      coalesce(sum(amount) filter (where kind = 'payment' and method = 'transfer'), 0) as transfer,
      coalesce(sum(amount) filter (where kind = 'payment' and method = 'card'), 0) as card,
      coalesce(-sum(amount) filter (where kind = 'refund' and method = 'cash'), 0) as refunds_cash,
      coalesce(-sum(amount) filter (where kind = 'refund' and method <> 'cash'), 0) as refunds_other
    from public.payments where cash_session_id = p_session
  ), inv as (
    select
      count(*) filter (where status = 'issued') as sales_count,
      count(*) filter (where status = 'voided') as voided_count,
      coalesce(sum(total) filter (where status = 'issued'), 0) as sales_total,
      coalesce(sum(balance) filter (where status = 'issued'), 0) as credit_total,
      coalesce(sum(line_discount_total + invoice_discount) filter (where status = 'issued'), 0) as discounts
    from public.invoices where cash_session_id = p_session
  )
  select jsonb_build_object(
    'id', s.id,
    'code', s.code,
    'status', s.status,
    'opened_by', s.opened_by,
    'opened_by_name', (select coalesce(p.full_name, p.email) from public.profiles p where p.id = s.opened_by),
    'opened_at', s.opened_at,
    'closed_at', s.closed_at,
    'opening_amount', s.opening_amount,
    'cash', pay.cash,
    'transfer', pay.transfer,
    'card', pay.card,
    'refunds_cash', pay.refunds_cash,
    'refunds_other', pay.refunds_other,
    'sales_count', inv.sales_count,
    'voided_count', inv.voided_count,
    'sales_total', inv.sales_total,
    'credit_total', inv.credit_total,
    'discounts', inv.discounts,
    'expected_cash', s.opening_amount + pay.cash - pay.refunds_cash,
    'counted_cash', s.counted_cash,
    'difference', s.difference,
    'notes', s.notes
  )
  from s, pay, inv;
$$;

create or replace function private.require(p_permission text)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.has_permission(p_permission) then
    raise exception 'No tienes permiso para esta acción' using errcode = '42501';
  end if;
end;
$$;

-- Caja --------------------------------------------------------------------------------

create or replace function public.open_cash_session(p_opening_amount numeric, p_notes text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_branch uuid := public.default_branch_id();
  v_id uuid;
begin
  perform private.require('usar_pos');
  if p_opening_amount is null or p_opening_amount < 0 then
    raise exception 'El fondo de caja no puede ser negativo' using errcode = '22023';
  end if;
  if private.open_session_of(auth.uid(), v_branch) is not null then
    raise exception 'Ya tienes una caja abierta' using errcode = '22023';
  end if;
  insert into public.cash_sessions (branch_id, opened_by, opening_amount, notes)
  values (v_branch, auth.uid(), round(p_opening_amount, 2), nullif(btrim(coalesce(p_notes, '')), ''))
  returning id into v_id;
  return v_id;
end;
$$;

-- Resumen de una caja: la propia (por defecto, la abierta) o cualquiera con permiso.
create or replace function public.cash_session_report(p_session uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_session uuid := coalesce(p_session, private.open_session_of(auth.uid(), public.default_branch_id()));
  v_owner uuid;
begin
  perform private.require('usar_pos');
  if v_session is null then
    return null;
  end if;
  select opened_by into v_owner from public.cash_sessions where id = v_session;
  if v_owner is null then
    return null;
  end if;
  if v_owner <> auth.uid() and not (public.has_permission('ver_reportes') or public.has_permission('anular_facturas')) then
    raise exception 'No tienes permiso para ver esa caja' using errcode = '42501';
  end if;
  return private.session_report(v_session);
end;
$$;

-- Cierre: efectivo esperado = fondo + cobros en efectivo − devoluciones en efectivo.
create or replace function public.close_cash_session(p_counted_cash numeric, p_notes text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session uuid := private.open_session_of(auth.uid(), public.default_branch_id());
  v_report jsonb;
  v_expected numeric;
begin
  perform private.require('usar_pos');
  if v_session is null then
    raise exception 'No tienes una caja abierta' using errcode = '22023';
  end if;
  if p_counted_cash is null or p_counted_cash < 0 then
    raise exception 'Indica el efectivo contado' using errcode = '22023';
  end if;
  perform 1 from public.cash_sessions where id = v_session for update;
  v_report := private.session_report(v_session);
  v_expected := (v_report ->> 'expected_cash')::numeric;

  update public.cash_sessions
  set status = 'closed',
      closed_by = auth.uid(),
      closed_at = now(),
      expected_cash = v_expected,
      counted_cash = round(p_counted_cash, 2),
      difference = round(p_counted_cash, 2) - v_expected,
      summary = v_report - 'id' - 'code' - 'status' - 'notes' - 'counted_cash' - 'difference' - 'closed_at',
      notes = coalesce(nullif(btrim(coalesce(p_notes, '')), ''), notes)
  where id = v_session;

  return private.session_report(v_session);
end;
$$;

-- Venta -----------------------------------------------------------------------------
-- Entrada:
-- {
--   "price_list": "retail" | "wholesale",
--   "customer_id": "uuid" | null,
--   "customer": { "name": "...", "phone": "...", "rnc": "..." } | null,
--   "order_id": "uuid" | null,
--   "items": [ { "variant_id": "uuid", "sale_unit": "unit" | "ml", "quantity": 2, "discount": 0 } ],
--   "invoice_discount": 0, "discount_reason": "...", "shipping_cost": 0 (si falta, el del pedido),
--   "payments": [ { "method": "cash" | "transfer" | "card", "amount": 1000, "reference": "..." } ],
--   "notes": "..."
-- }
-- Los precios salen de la base. Lo que no se paga queda a crédito (requiere cliente).
create or replace function public.create_invoice(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_branch uuid := public.default_branch_id();
  v_settings public.store_settings;
  v_session uuid;
  v_list text := coalesce(nullif(p_payload ->> 'price_list', ''), 'retail');
  v_customer public.customers;
  v_customer_id uuid := nullif(p_payload ->> 'customer_id', '')::uuid;
  v_cname text := nullif(btrim(coalesce(p_payload #>> '{customer,name}', '')), '');
  v_cphone text := nullif(regexp_replace(coalesce(p_payload #>> '{customer,phone}', ''), '[^0-9]', '', 'g'), '');
  v_crnc text := nullif(btrim(coalesce(p_payload #>> '{customer,rnc}', '')), '');
  v_order public.orders;
  v_order_id uuid := nullif(p_payload ->> 'order_id', '')::uuid;
  v_notes text := nullif(btrim(coalesce(p_payload ->> 'notes', '')), '');
  v_reason text := nullif(btrim(coalesce(p_payload ->> 'discount_reason', '')), '');
  v_inv_disc numeric := round(coalesce((p_payload ->> 'invoice_discount')::numeric, 0), 2);
  v_shipping numeric := round(coalesce((p_payload ->> 'shipping_cost')::numeric, 0), 2);
  v_count integer;
  v_line_disc numeric;
  v_subtotal numeric;
  v_total numeric;
  v_tax numeric;
  v_noncash numeric := 0;
  v_cash_in numeric := 0;
  v_cash_applied numeric;
  v_change numeric;
  v_paid numeric;
  v_balance numeric;
  v_pay jsonb;
  v_invoice uuid := gen_random_uuid();
  v_code text;
  v_line record;
  v_alloc record;
  v_item_id uuid;
begin
  perform private.require('usar_pos');
  select * into v_settings from public.store_settings where id = 1;

  v_session := private.open_session_of(v_uid, v_branch);
  if v_session is null then
    raise exception 'Abre la caja antes de facturar' using errcode = '22023';
  end if;
  if v_list not in ('retail', 'wholesale') then
    raise exception 'Lista de precios inválida' using errcode = '22023';
  end if;
  if jsonb_typeof(p_payload -> 'items') is distinct from 'array' then
    raise exception 'La factura no tiene productos' using errcode = '22023';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'Las notas son demasiado largas' using errcode = '22023';
  end if;

  -- Pedido web que se convierte en factura.
  if v_order_id is not null then
    select * into v_order from public.orders where id = v_order_id for update;
    if v_order.id is null then
      raise exception 'Pedido no encontrado' using errcode = '22023';
    end if;
    if v_order.status = 'cancelled' then
      raise exception 'El pedido % está cancelado', v_order.number using errcode = '22023';
    end if;
    if v_order.invoice_id is not null then
      raise exception 'El pedido % ya fue facturado', v_order.number using errcode = '22023';
    end if;
    if not p_payload ? 'shipping_cost' then
      v_shipping := v_order.shipping_cost;
    end if;
    if v_customer_id is null and v_cname is null then
      v_customer_id := v_order.customer_id;
      v_cname := v_order.customer_name;
      v_cphone := v_order.customer_phone;
    end if;
  end if;

  -- Cliente: registrado, o se busca/crea por teléfono.
  if v_customer_id is null and v_cphone is not null then
    if char_length(v_cphone) < 7 or char_length(v_cphone) > 15 then
      raise exception 'Teléfono del cliente inválido' using errcode = '22023';
    end if;
    select id into v_customer_id from public.customers
    where branch_id = v_branch and phone = v_cphone and active
    order by created_at
    limit 1;
    if v_customer_id is null and v_cname is not null then
      insert into public.customers (branch_id, full_name, phone, rnc)
      values (v_branch, left(v_cname, 120), v_cphone, v_crnc)
      returning id into v_customer_id;
    end if;
  end if;
  if v_customer_id is not null then
    select * into v_customer from public.customers where id = v_customer_id and active;
    if v_customer.id is null then
      raise exception 'Cliente no encontrado o inactivo' using errcode = '22023';
    end if;
    v_cname := coalesce(v_cname, v_customer.full_name);
    v_cphone := coalesce(v_cphone, v_customer.phone);
    v_crnc := coalesce(v_crnc, v_customer.rnc);
  end if;
  if v_list = 'wholesale' and coalesce(v_customer.customer_type, '') <> 'wholesale' then
    raise exception 'El precio mayorista requiere un cliente mayorista' using errcode = '22023';
  end if;

  -- Líneas con precio de la base.
  drop table if exists _inv_req, _inv_lines;
  create temporary table _inv_req on commit drop as
  select ord::smallint as line_no,
         (e ->> 'variant_id')::uuid as variant_id,
         coalesce(nullif(e ->> 'sale_unit', ''), 'unit') as sale_unit,
         round((e ->> 'quantity')::numeric, 2) as quantity,
         round(coalesce((e ->> 'discount')::numeric, 0), 2) as discount
  from jsonb_array_elements(p_payload -> 'items') with ordinality as t (e, ord);

  select count(*) into v_count from _inv_req;
  if v_count = 0 or v_count > 100 then
    raise exception 'La factura debe tener entre 1 y 100 líneas' using errcode = '22023';
  end if;
  if exists (
    select 1 from _inv_req
    where variant_id is null or sale_unit not in ('unit', 'ml') or quantity is null or quantity <= 0
      or (sale_unit = 'unit' and (quantity <> trunc(quantity) or quantity > 999))
      or (sale_unit = 'ml' and quantity > 10000)
      or discount < 0
  ) then
    raise exception 'Hay líneas con cantidad o descuento inválido' using errcode = '22023';
  end if;

  create temporary table _inv_lines on commit drop as
  select r.line_no, r.variant_id, r.sale_unit, r.quantity, r.discount,
         v.sku, v.kind, v.size_ml,
         p.name as product_name,
         case when r.sale_unit = 'ml' then trim_scale(r.quantity)::text || ' ml sueltos de '
              else '' end
           || case when v.kind = 'decant' then 'Decant ' else '' end || trim_scale(v.size_ml)::text || ' ml'
           as variant_label,
         case when r.sale_unit = 'ml' then round(v.retail_price / v.size_ml, 2) else v.retail_price end as list_price,
         case when r.sale_unit = 'ml' then round(v.retail_price / v.size_ml, 2)
              else private.variant_price(
                v.id,
                (select sum(r2.quantity) from _inv_req r2 where r2.variant_id = r.variant_id and r2.sale_unit = 'unit'),
                v_list)
         end as unit_price,
         -- Unidades para la salida de stock (ml sueltos = fracción del frasco).
         case when r.sale_unit = 'ml' then r.quantity / v.size_ml else r.quantity end as stock_units
  from _inv_req r
  join public.product_variants v on v.id = r.variant_id and v.active
  join public.products p on p.id = v.product_id and p.active;

  if (select count(*) from _inv_lines) <> v_count then
    raise exception 'Hay productos inactivos o inexistentes en la factura' using errcode = '22023';
  end if;
  if exists (select 1 from _inv_lines where sale_unit = 'ml' and kind <> 'bottle') then
    raise exception 'Solo se venden ml sueltos de un frasco' using errcode = '22023';
  end if;
  if exists (select 1 from _inv_lines where discount > round(unit_price * quantity, 2)) then
    raise exception 'El descuento de una línea supera su importe' using errcode = '22023';
  end if;

  select coalesce(sum(discount), 0), coalesce(sum(round(unit_price * quantity, 2) - discount), 0)
  into v_line_disc, v_subtotal
  from _inv_lines;

  if v_inv_disc < 0 or v_inv_disc > v_subtotal then
    raise exception 'El descuento de la factura no es válido' using errcode = '22023';
  end if;
  if (v_line_disc > 0 or v_inv_disc > 0) and not public.has_permission('dar_descuentos') then
    raise exception 'No tienes permiso para aplicar descuentos' using errcode = '42501';
  end if;

  if v_shipping < 0 or v_shipping > 100000 then
    raise exception 'Costo de envío inválido' using errcode = '22023';
  end if;

  -- Impuesto (ITBIS): incluido en el precio por defecto. El envío va aparte, sin ITBIS.
  if v_settings.prices_include_tax then
    v_total := v_subtotal - v_inv_disc;
    v_tax := round(v_total - v_total / (1 + v_settings.tax_rate / 100), 2);
  else
    v_tax := round((v_subtotal - v_inv_disc) * v_settings.tax_rate / 100, 2);
    v_total := v_subtotal - v_inv_disc + v_tax;
  end if;
  v_total := v_total + v_shipping;

  -- Pagos: tarjeta y transferencia no pueden pasar del total; el efectivo da vuelto.
  if p_payload ? 'payments' and jsonb_typeof(p_payload -> 'payments') <> 'array' then
    raise exception 'Pagos inválidos' using errcode = '22023';
  end if;
  for v_pay in select * from jsonb_array_elements(coalesce(p_payload -> 'payments', '[]'::jsonb)) loop
    if v_pay ->> 'method' not in ('cash', 'transfer', 'card')
       or (v_pay ->> 'amount')::numeric is null or (v_pay ->> 'amount')::numeric <= 0 then
      raise exception 'Pago inválido' using errcode = '22023';
    end if;
    if v_pay ->> 'method' = 'cash' then
      v_cash_in := v_cash_in + round((v_pay ->> 'amount')::numeric, 2);
    else
      v_noncash := v_noncash + round((v_pay ->> 'amount')::numeric, 2);
    end if;
  end loop;
  if v_noncash > v_total then
    raise exception 'Los pagos con tarjeta o transferencia superan el total' using errcode = '22023';
  end if;
  v_cash_applied := least(v_cash_in, v_total - v_noncash);
  v_change := v_cash_in - v_cash_applied;
  v_paid := v_noncash + v_cash_applied;
  v_balance := v_total - v_paid;
  if v_balance > 0 and v_customer_id is null then
    raise exception 'Para dejar saldo a crédito elige o registra un cliente' using errcode = '22023';
  end if;

  -- Guardar ------------------------------------------------------------------------
  v_code := private.next_document_number(v_branch, 'invoice');

  insert into public.invoices (
    id, code, branch_id, cash_session_id, order_id, customer_id, customer_name, customer_phone, customer_rnc,
    price_list, currency_code, subtotal, line_discount_total, invoice_discount, discount_reason, discount_by,
    shipping_cost, tax_rate, prices_include_tax, tax_total, total, paid_total, balance, change_given, notes, cashier_id
  ) values (
    v_invoice, v_code, v_branch, v_session, v_order_id, v_customer_id,
    coalesce(left(v_cname, 120), 'Consumidor final'), v_cphone, v_crnc,
    v_list, v_settings.currency_code, v_subtotal, v_line_disc, v_inv_disc, v_reason,
    case when v_line_disc > 0 or v_inv_disc > 0 then v_uid end,
    v_shipping, v_settings.tax_rate, v_settings.prices_include_tax, v_tax, v_total, v_paid, v_balance, v_change, v_notes, v_uid
  );

  for v_line in select * from _inv_lines order by line_no loop
    insert into public.invoice_items (
      id, invoice_id, line_no, variant_id, sku, product_name, variant_label, sale_unit,
      quantity, list_price, unit_price, discount, line_total
    ) values (
      gen_random_uuid(), v_invoice, v_line.line_no, v_line.variant_id, v_line.sku, v_line.product_name,
      v_line.variant_label, v_line.sale_unit, v_line.quantity, v_line.list_price, v_line.unit_price,
      v_line.discount, round(v_line.unit_price * v_line.quantity, 2) - v_line.discount
    )
    returning id into v_item_id;

    begin
      for v_alloc in
        select * from private.consume_stock(
          v_line.variant_id, v_line.stock_units, 'sale', 'invoice_item', v_item_id, null, v_code, v_branch)
      loop
        insert into public.invoice_item_lots (invoice_item_id, lot_id, quantity_ml, unit_cost, cost)
        values (v_item_id, v_alloc.lot_id, v_alloc.quantity_ml, v_alloc.unit_cost, v_alloc.cost);
      end loop;
    exception when sqlstate 'P0001' then
      if sqlerrm = 'insufficient_stock' then
        raise exception 'insufficient_stock' using errcode = 'P0001',
          detail = v_line.product_name || ' ' || v_line.variant_label;
      end if;
      raise;
    end;
  end loop;

  for v_pay in select * from jsonb_array_elements(coalesce(p_payload -> 'payments', '[]'::jsonb)) loop
    continue when v_pay ->> 'method' = 'cash';
    insert into public.payments (invoice_id, branch_id, cash_session_id, method, amount, reference, received_by)
    values (
      v_invoice, v_branch, v_session, v_pay ->> 'method', round((v_pay ->> 'amount')::numeric, 2),
      nullif(left(btrim(coalesce(v_pay ->> 'reference', '')), 80), ''), v_uid
    );
  end loop;
  if v_cash_applied > 0 then
    insert into public.payments (invoice_id, branch_id, cash_session_id, method, amount, tendered, received_by)
    values (v_invoice, v_branch, v_session, 'cash', v_cash_applied, v_cash_in, v_uid);
  end if;

  if v_order_id is not null then
    update public.orders
    set invoice_id = v_invoice,
        status = case when delivery_method = 'pickup' then 'delivered' else status end
    where id = v_order_id;
  end if;

  return jsonb_build_object(
    'id', v_invoice, 'code', v_code, 'total', v_total, 'tax', v_tax,
    'paid', v_paid, 'change', v_change, 'balance', v_balance
  );
end;
$$;

-- Abono a una factura con saldo pendiente (crédito).
create or replace function public.add_invoice_payment(
  p_invoice uuid,
  p_method text,
  p_amount numeric,
  p_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_session uuid;
  v_amount numeric := round(p_amount, 2);
begin
  perform private.require('usar_pos');
  v_session := private.open_session_of(auth.uid(), public.default_branch_id());
  if v_session is null then
    raise exception 'Abre la caja antes de cobrar' using errcode = '22023';
  end if;
  if p_method not in ('cash', 'transfer', 'card') then
    raise exception 'Método de pago inválido' using errcode = '22023';
  end if;
  select * into v_inv from public.invoices where id = p_invoice for update;
  if v_inv.id is null or v_inv.status <> 'issued' then
    raise exception 'La factura no existe o está anulada' using errcode = '22023';
  end if;
  if v_amount is null or v_amount <= 0 or v_amount > v_inv.balance then
    raise exception 'El abono debe ser mayor que cero y no pasar del saldo (%)', v_inv.balance using errcode = '22023';
  end if;
  insert into public.payments (invoice_id, branch_id, cash_session_id, method, amount, reference, received_by)
  values (p_invoice, v_inv.branch_id, v_session, p_method, v_amount,
          nullif(left(btrim(coalesce(p_reference, '')), 80), ''), auth.uid());
  update public.invoices
  set paid_total = paid_total + v_amount, balance = balance - v_amount
  where id = p_invoice;
  return jsonb_build_object('balance', v_inv.balance - v_amount);
end;
$$;

-- Devuelve al lote original lo que salió para una línea (los lotes más recientes primero).
create or replace function private.restore_item(p_item uuid, p_ml numeric, p_ref_type text, p_ref uuid, p_note text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_need numeric := p_ml;
  v_take numeric;
  v_row record;
  v_variant uuid;
begin
  select variant_id into v_variant from public.invoice_items where id = p_item;
  for v_row in
    select id, lot_id, quantity_ml - returned_ml as open_ml
    from public.invoice_item_lots
    where invoice_item_id = p_item and quantity_ml > returned_ml
    order by created_at desc, id desc
    for update
  loop
    exit when v_need <= 0;
    v_take := least(v_row.open_ml, v_need);
    perform private.restore_stock(v_row.lot_id, v_take, v_variant, p_ref_type, p_ref, p_note);
    update public.invoice_item_lots set returned_ml = returned_ml + v_take where id = v_row.id;
    v_need := v_need - v_take;
  end loop;
  if v_need > 0.005 then
    raise exception 'No se puede devolver más de lo vendido' using errcode = '22023';
  end if;
end;
$$;

-- Reembolsa por método lo cobrado (anulación). Devuelve el total reembolsado.
create or replace function private.refund_payments(p_invoice uuid, p_session uuid)
returns numeric
language plpgsql
set search_path = ''
as $$
declare
  v_row record;
  v_total numeric := 0;
begin
  for v_row in
    select method, sum(amount) as net, branch_id
    from public.payments where invoice_id = p_invoice
    group by method, branch_id
    having sum(amount) > 0
  loop
    if v_row.method = 'cash' and p_session is null then
      raise exception 'Abre la caja para devolver el efectivo' using errcode = '22023';
    end if;
    insert into public.payments (invoice_id, branch_id, cash_session_id, kind, method, amount, received_by)
    values (p_invoice, v_row.branch_id, p_session, 'refund', v_row.method, -v_row.net, auth.uid());
    v_total := v_total + v_row.net;
  end loop;
  return v_total;
end;
$$;

-- Anular una factura completa: restituye todo al lote original y reembolsa los pagos.
create or replace function public.void_invoice(p_invoice uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_item record;
  v_refunded numeric;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  perform private.require('anular_facturas');
  if char_length(v_reason) < 3 or char_length(v_reason) > 300 then
    raise exception 'Indica el motivo de la anulación' using errcode = '22023';
  end if;
  select * into v_inv from public.invoices where id = p_invoice for update;
  if v_inv.id is null then
    raise exception 'Factura no encontrada' using errcode = '22023';
  end if;
  if v_inv.status = 'voided' then
    raise exception 'La factura % ya está anulada', v_inv.code using errcode = '22023';
  end if;
  if exists (select 1 from public.credit_notes where invoice_id = p_invoice) then
    raise exception 'La factura % tiene devoluciones: devuelva el resto con otra nota', v_inv.code
      using errcode = '22023';
  end if;

  for v_item in select id, quantity from public.invoice_items where invoice_id = p_invoice loop
    perform private.restore_item(
      v_item.id,
      (select sum(quantity_ml - returned_ml) from public.invoice_item_lots where invoice_item_id = v_item.id),
      'invoice_void', p_invoice, 'Anulación ' || v_inv.code);
    update public.invoice_items set returned_quantity = quantity where id = v_item.id;
  end loop;

  v_refunded := private.refund_payments(p_invoice, private.open_session_of(auth.uid(), v_inv.branch_id));

  update public.invoices
  set status = 'voided', voided_at = now(), voided_by = auth.uid(), void_reason = v_reason,
      refunded_total = total, paid_total = 0, balance = 0
  where id = p_invoice;

  -- El pedido queda libre para facturarse de nuevo.
  update public.orders set invoice_id = null where invoice_id = p_invoice;

  return jsonb_build_object('code', v_inv.code, 'refunded', v_refunded);
end;
$$;

-- Devolución parcial o total con nota D-000001.
-- { "invoice_id": "uuid", "reason": "...", "refund_method": "cash",
--   "items": [ { "invoice_item_id": "uuid", "quantity": 1 } ] }
-- Lo devuelto primero rebaja el saldo a crédito; el resto se reembolsa.
create or replace function public.return_invoice_items(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_invoice uuid := (p_payload ->> 'invoice_id')::uuid;
  v_reason text := btrim(coalesce(p_payload ->> 'reason', ''));
  v_method text := coalesce(nullif(p_payload ->> 'refund_method', ''), 'cash');
  v_session uuid;
  v_note uuid := gen_random_uuid();
  v_code text;
  v_req record;
  v_item public.invoice_items;
  v_alloc_ml numeric;
  v_factor numeric;
  v_amount numeric;
  v_total numeric := 0;
  v_applied numeric;
  v_refund numeric;
  v_lines integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  perform private.require('anular_facturas');
  if char_length(v_reason) < 3 or char_length(v_reason) > 300 then
    raise exception 'Indica el motivo de la devolución' using errcode = '22023';
  end if;
  if v_method not in ('cash', 'transfer', 'card') then
    raise exception 'Método de reembolso inválido' using errcode = '22023';
  end if;
  select * into v_inv from public.invoices where id = v_invoice for update;
  if v_inv.id is null or v_inv.status <> 'issued' then
    raise exception 'La factura no existe o está anulada' using errcode = '22023';
  end if;
  v_session := private.open_session_of(auth.uid(), v_inv.branch_id);
  -- Proporción del total de la factura que corresponde a cada peso de línea
  -- (reparte el descuento general y el impuesto agregado; el envío no se reembolsa).
  v_factor := case when v_inv.subtotal > 0 then (v_inv.total - v_inv.shipping_cost) / v_inv.subtotal else 0 end;

  v_code := private.next_document_number(v_inv.branch_id, 'credit_note');

  for v_req in
    select (e ->> 'invoice_item_id')::uuid as item_id, round((e ->> 'quantity')::numeric, 2) as quantity
    from jsonb_array_elements(coalesce(p_payload -> 'items', '[]'::jsonb)) e
  loop
    continue when v_req.quantity is null or v_req.quantity = 0;
    select * into v_item from public.invoice_items where id = v_req.item_id and invoice_id = v_invoice for update;
    if v_item.id is null then
      raise exception 'La línea no pertenece a la factura' using errcode = '22023';
    end if;
    if v_req.quantity < 0 or v_req.quantity > v_item.quantity - v_item.returned_quantity
       or (v_item.sale_unit = 'unit' and v_req.quantity <> trunc(v_req.quantity)) then
      raise exception 'Cantidad a devolver inválida para %', v_item.product_name using errcode = '22023';
    end if;

    select sum(quantity_ml) into v_alloc_ml from public.invoice_item_lots where invoice_item_id = v_item.id;
    perform private.restore_item(
      v_item.id, round(v_alloc_ml * v_req.quantity / v_item.quantity, 2), 'credit_note', v_note, v_code);

    v_amount := round(v_item.line_total * v_req.quantity / v_item.quantity * v_factor, 2);
    v_items := v_items || jsonb_build_object('item', v_item.id, 'quantity', v_req.quantity, 'amount', v_amount);
    update public.invoice_items set returned_quantity = returned_quantity + v_req.quantity where id = v_item.id;
    v_total := v_total + v_amount;
    v_lines := v_lines + 1;
  end loop;

  if v_lines = 0 then
    raise exception 'Elige al menos un producto para devolver' using errcode = '22023';
  end if;
  -- Redondeos: nunca más de lo que queda por devolver.
  v_total := least(v_total, v_inv.total - v_inv.refunded_total);
  v_applied := least(v_inv.balance, v_total);
  v_refund := v_total - v_applied;

  if v_refund > 0 then
    if v_method = 'cash' and v_session is null then
      raise exception 'Abre la caja para devolver el efectivo' using errcode = '22023';
    end if;
    if v_refund > (select coalesce(sum(amount), 0) from public.payments where invoice_id = v_invoice and method = v_method) then
      raise exception 'El reembolso supera lo cobrado con ese método' using errcode = '22023';
    end if;
    insert into public.payments (invoice_id, branch_id, cash_session_id, kind, method, amount, received_by)
    values (v_invoice, v_inv.branch_id, v_session, 'refund', v_method, -v_refund, auth.uid());
  end if;

  insert into public.credit_notes (
    id, code, branch_id, invoice_id, reason, total, applied_to_balance, refund_amount, refund_method,
    cash_session_id, created_by
  ) values (
    v_note, v_code, v_inv.branch_id, v_invoice, v_reason, v_total, v_applied, v_refund,
    case when v_refund > 0 then v_method end, v_session, auth.uid()
  );
  insert into public.credit_note_items (credit_note_id, invoice_item_id, quantity, amount)
  select v_note, (e ->> 'item')::uuid, (e ->> 'quantity')::numeric, (e ->> 'amount')::numeric
  from jsonb_array_elements(v_items) e;

  update public.invoices
  set refunded_total = refunded_total + v_total,
      paid_total = paid_total - v_refund,
      balance = balance - v_applied
  where id = v_invoice;

  return jsonb_build_object('id', v_note, 'code', v_code, 'total', v_total, 'refund', v_refund, 'applied', v_applied);
end;
$$;

-- Búsqueda del POS: código de barras o SKU exacto primero, luego por nombre o marca.
create or replace function public.pos_search(p_query text, p_limit integer default 20)
returns table (
  variant_id uuid,
  product_id uuid,
  product_name text,
  brand_name text,
  image_url text,
  sku text,
  barcode text,
  kind text,
  size_ml numeric,
  retail_price numeric,
  available numeric,
  exact boolean,
  tiers jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := btrim(coalesce(p_query, ''));
begin
  perform private.require('usar_pos');
  return query
  select v.id, p.id, p.name, b.name, p.image_url, v.sku, v.barcode, v.kind, v.size_ml, v.retail_price,
         public.variant_available(v.id),
         (lower(v.sku) = lower(v_q) or v.barcode = v_q),
         coalesce((
           select jsonb_agg(jsonb_build_object('min_qty', t.min_qty, 'max_qty', t.max_qty, 'unit_price', t.unit_price)
                            order by t.min_qty)
           from public.price_tiers t where t.variant_id = v.id and t.active
         ), '[]'::jsonb)
  from public.product_variants v
  join public.products p on p.id = v.product_id and p.active
  left join public.brands b on b.id = p.brand_id
  where v.active and (
    v_q = ''
    or lower(v.sku) = lower(v_q) or v.barcode = v_q
    or p.name ilike '%' || v_q || '%'
    or b.name ilike '%' || v_q || '%'
    or v.sku ilike '%' || v_q || '%'
  )
  order by (lower(v.sku) = lower(v_q) or v.barcode = v_q) desc, p.name, v.kind, v.size_ml desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

-- Márgenes (solo con ver_costos) -----------------------------------------------------------
-- Ganancia real = venta neta (sin impuesto, ya con descuentos y devoluciones) − costo de los lotes.

create view public.invoice_item_margins as
select it.id as invoice_item_id,
       it.invoice_id,
       round(c.cost_net, 2) as cost,
       round(
         (it.line_total * (it.quantity - it.returned_quantity) / it.quantity)
         * case when i.subtotal > 0 then (i.total - i.tax_total - i.shipping_cost) / i.subtotal else 0 end, 2
       ) as net_sales
from public.invoice_items it
join public.invoices i on i.id = it.invoice_id
cross join lateral (
  select coalesce(sum(l.cost * (l.quantity_ml - l.returned_ml) / l.quantity_ml), 0) as cost_net
  from public.invoice_item_lots l where l.invoice_item_id = it.id
) c
where public.has_permission('ver_costos');

create view public.invoice_margins as
select i.id as invoice_id,
       i.code,
       i.created_at,
       i.status,
       coalesce(sum(m.net_sales), 0) as net_sales,
       coalesce(sum(m.cost), 0) as cost,
       coalesce(sum(m.net_sales), 0) - coalesce(sum(m.cost), 0) as profit,
       case when coalesce(sum(m.net_sales), 0) > 0
            then round((coalesce(sum(m.net_sales), 0) - coalesce(sum(m.cost), 0)) / sum(m.net_sales) * 100, 1)
       end as margin_pct
from public.invoices i
left join public.invoice_item_margins m on m.invoice_id = i.id
where public.has_permission('ver_costos')
group by i.id;

-- Privilegios ---------------------------------------------------------------------------
revoke all on function
  private.next_document_number(uuid, text),
  private.open_session_of(uuid, uuid),
  private.variant_price(uuid, numeric, text),
  private.session_report(uuid),
  private.require(text),
  private.restore_item(uuid, numeric, text, uuid, text),
  private.refund_payments(uuid, uuid)
from public, anon, authenticated;

revoke all on function
  public.open_cash_session(numeric, text),
  public.cash_session_report(uuid),
  public.close_cash_session(numeric, text),
  public.create_invoice(jsonb),
  public.add_invoice_payment(uuid, text, numeric, text),
  public.void_invoice(uuid, text),
  public.return_invoice_items(jsonb),
  public.pos_search(text, integer)
from public, anon, authenticated;

grant execute on function
  public.open_cash_session(numeric, text),
  public.cash_session_report(uuid),
  public.close_cash_session(numeric, text),
  public.create_invoice(jsonb),
  public.add_invoice_payment(uuid, text, numeric, text),
  public.void_invoice(uuid, text),
  public.return_invoice_items(jsonb),
  public.pos_search(text, integer)
to authenticated;

revoke all on public.invoice_item_margins, public.invoice_margins from anon, authenticated;
grant select on public.invoice_item_margins, public.invoice_margins to authenticated;
