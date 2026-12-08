begin;

create table private.order_whatsapp_consent (
  order_id uuid primary key references public.orders(id),
  granted_at timestamptz not null default now()
);
create table private.order_payment_confirmations (
  order_id uuid primary key references public.orders(id),
  method text not null check (method in ('transfer', 'card', 'cash')),
  reference text,
  amount numeric(12,2) not null check (amount > 0),
  verified_by uuid not null,
  verified_at timestamptz not null default now(),
  invoice_id uuid references public.invoices(id)
);
revoke all on private.order_whatsapp_consent, private.order_payment_confirmations from public, anon, authenticated;

create table public.order_whatsapp_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  kind text not null check (kind in ('received', 'paid')),
  state text not null default 'pending' check (state in ('pending','preparing','sending','sent','delivered','failed','uncertain')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  attempt_id uuid unique,
  sender_id text,
  provider_id text unique,
  error text,
  document_name text,
  document_pdf text,
  unique (order_id, kind)
);
alter table public.order_whatsapp_outbox enable row level security;
revoke all on public.order_whatsapp_outbox from public, anon, authenticated;
grant select, update on public.order_whatsapp_outbox to service_role;
create index order_whatsapp_pending_idx on public.order_whatsapp_outbox(created_at) where state in ('pending','preparing');

create function private.enqueue_order_received(p_order uuid, p_consent boolean) returns void
language plpgsql set search_path = '' as $$
begin
  if p_consent is true then
    insert into private.order_whatsapp_consent(order_id) values (p_order) on conflict do nothing;
    insert into public.order_whatsapp_outbox(order_id,kind) values(p_order,'received') on conflict do nothing;
  end if;
end;
$$;
revoke all on function private.enqueue_order_received(uuid,boolean) from public, anon, authenticated;

create function public.create_order_with_whatsapp(p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_order jsonb;
begin
  v_order := public.create_order(p_payload);
  perform private.enqueue_order_received((v_order->>'id')::uuid, p_payload->'whatsapp_opt_in' = 'true'::jsonb);
  return v_order;
end;
$$;
revoke all on function public.create_order_with_whatsapp(jsonb) from public, anon, authenticated;
grant execute on function public.create_order_with_whatsapp(jsonb) to service_role;

create function public.start_azul_with_whatsapp(p_payload jsonb,p_id uuid,p_amount bigint,p_merchant_id text,p_currency_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_result jsonb; v_order uuid;
begin
  v_result := public.start_azul_payment(p_payload,p_id,p_amount,p_merchant_id,p_currency_code);
  if v_result ? 'reference' then
    select order_id into strict v_order from private.azul_attempts where id=p_id;
    perform private.enqueue_order_received(v_order,p_payload->'whatsapp_opt_in' = 'true'::jsonb);
    v_result := v_result || jsonb_build_object('order_id',v_order);
  end if;
  return v_result;
end;
$$;
revoke all on function public.start_azul_with_whatsapp(jsonb,uuid,bigint,text,text) from public, anon, authenticated;
grant execute on function public.start_azul_with_whatsapp(jsonb,uuid,bigint,text,text) to service_role;

create function private.order_payment_summary(p_order uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'status', case when i.status='voided' or i.refunded_total>0 then 'reversed'
      when a.status='paid' or (i.status='issued' and i.balance=0) or (p.order_id is not null and i.id is null) then 'paid'
      when o.status='cancelled' then 'cancelled' else 'pending' end,
    'confirmable', o.status<>'cancelled' and a.id is null and p.order_id is null and
      ((i.id is null and o.total>0) or (i.status='issued' and i.balance>0 and i.refunded_total=0)),
    'amount', case when i.id is not null then i.balance else o.total end,
    'invoice_id', o.invoice_id, 'receipt', p.order_id is not null and p.invoice_id is null,
    'prepaid', p.order_id is not null and o.invoice_id is null,
    'verified_at', p.verified_at, 'verified_by', coalesce(u.full_name,u.email),
    'method', p.method, 'reference', p.reference, 'confirmed_amount', p.amount,
    'consent', c.order_id is not null,
    'notices', coalesce((select jsonb_object_agg(w.kind,jsonb_build_object(
      'state',w.state,'updated_at',w.updated_at,'error',w.error
    )) from public.order_whatsapp_outbox w where w.order_id=o.id),'{}'::jsonb)
  )
  from public.orders o
  left join public.invoices i on i.id=o.invoice_id
  left join private.azul_attempts a on a.order_id=o.id
  left join private.order_payment_confirmations p on p.order_id=o.id
  left join public.profiles u on u.id=p.verified_by
  left join private.order_whatsapp_consent c on c.order_id=o.id
  where o.id=p_order and o.branch_id=public.default_branch_id();
$$;
revoke all on function private.order_payment_summary(uuid) from public, anon, authenticated;

create function public.order_payment_info(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.has_permission('gestionar_pedidos') or public.has_permission('usar_pos') or public.has_permission('ver_reportes')) then
    raise exception 'Permiso denegado' using errcode='42501';
  end if;
  return private.order_payment_summary(p_order);
end;
$$;
revoke all on function public.order_payment_info(uuid) from public, anon, service_role;
grant execute on function public.order_payment_info(uuid) to authenticated;

create function public.list_order_payment_states(p_orders uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_permission('gestionar_pedidos') then
    raise exception 'Permiso denegado' using errcode='42501';
  end if;
  if cardinality(p_orders)>20 then
    raise exception 'Demasiados pedidos' using errcode='22023';
  end if;
  return coalesce((select jsonb_object_agg(id,private.order_payment_summary(id)->'status')
    from public.orders where id=any(p_orders) and branch_id=public.default_branch_id()),'{}'::jsonb);
end;
$$;
revoke all on function public.list_order_payment_states(uuid[]) from public, anon;
grant execute on function public.list_order_payment_states(uuid[]) to authenticated;

create function public.confirm_order_payment(p_order uuid,p_method text,p_amount numeric,p_reference text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order public.orders; v_invoice public.invoices; v_amount numeric;
  v_reference text := nullif(btrim(p_reference),'');
begin
  if not (public.has_permission('gestionar_pedidos') and public.has_permission('usar_pos')) then
    raise exception 'No tienes permiso para confirmar pagos' using errcode='42501';
  end if;
  select * into v_order from public.orders where id=p_order and branch_id=public.default_branch_id() for update;
  if not found then raise exception 'Pedido no encontrado' using errcode='22023'; end if;
  if exists(select 1 from private.order_payment_confirmations where order_id=p_order) then
    return private.order_payment_summary(p_order);
  end if;
  if v_order.status='cancelled' or exists(select 1 from private.azul_attempts where order_id=p_order) then
    raise exception 'Este pedido no admite confirmación manual' using errcode='22023';
  end if;
  if v_order.invoice_id is not null then
    select * into strict v_invoice from public.invoices where id=v_order.invoice_id for update;
    if v_invoice.status<>'issued' or v_invoice.refunded_total>0 then
      raise exception 'Revisa la factura en el punto de venta' using errcode='22023';
    end if;
    if v_invoice.balance=0 then return private.order_payment_summary(p_order); end if;
    v_amount:=v_invoice.balance;
  else
    v_amount:=v_order.total;
  end if;
  if p_method is null or p_method not in ('transfer','card','cash') or (p_method='cash' and v_order.invoice_id is null) then
    raise exception 'Selecciona un método válido. El efectivo de pedidos sin factura se registra en POS.' using errcode='22023';
  end if;
  if p_amount is distinct from v_amount or v_amount<=0 then
    raise exception 'El importe cambió. Recarga el pedido para revisarlo.' using errcode='22023';
  end if;
  if (p_method='transfer' and v_reference is null) or length(v_reference)>80 then
    raise exception 'Indica una referencia de transferencia válida.' using errcode='22023';
  end if;
  if v_order.invoice_id is not null then
    perform public.add_invoice_payment(v_order.invoice_id,p_method,v_amount,v_reference);
  end if;
  insert into private.order_payment_confirmations(order_id,method,reference,amount,verified_by,invoice_id)
  values(p_order,p_method,v_reference,v_amount,auth.uid(),v_order.invoice_id);
  if exists(select 1 from private.order_whatsapp_consent where order_id=p_order) then
    insert into public.order_whatsapp_outbox(order_id,kind) values(p_order,'paid') on conflict do nothing;
  end if;
  return private.order_payment_summary(p_order);
end;
$$;
revoke all on function public.confirm_order_payment(uuid,text,numeric,text) from public, anon, service_role;
grant execute on function public.confirm_order_payment(uuid,text,numeric,text) to authenticated;

-- El POS aplica exactamente el pago ya verificado, sin volver a solicitar un cobro.
alter function public.create_invoice(jsonb) rename to create_invoice_ledger;
revoke all on function public.create_invoice_ledger(jsonb) from public, anon, authenticated, service_role;
create function public.create_invoice(p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_order uuid := nullif(p_payload->>'order_id','')::uuid;
  v_payment private.order_payment_confirmations; v_result jsonb;
begin
  perform private.require('usar_pos');
  if v_order is not null then
    perform 1 from public.orders where id=v_order and branch_id=public.default_branch_id() for update;
    if not found then raise exception 'Pedido no encontrado' using errcode='22023'; end if;
    select * into v_payment from private.order_payment_confirmations where order_id=v_order;
  end if;
  if v_payment.order_id is null then return public.create_invoice_ledger(p_payload); end if;
  if jsonb_array_length(coalesce(p_payload->'payments','[]'::jsonb))<>0 then
    raise exception 'El pedido ya tiene un pago verificado. Reabre el cobro para aplicar ese pago.' using errcode='22023';
  end if;
  v_result:=public.create_invoice_ledger(jsonb_set(p_payload,'{payments}',jsonb_build_array(jsonb_build_object(
    'method',v_payment.method,'amount',v_payment.amount,'reference',v_payment.reference))));
  if (v_result->>'total')::numeric is distinct from v_payment.amount then
    raise exception 'El total de la factura debe coincidir con el pago verificado.' using errcode='22023';
  end if;
  return v_result;
end;
$$;
revoke all on function public.create_invoice(jsonb) from public, anon;
grant execute on function public.create_invoice(jsonb) to authenticated;

create function public.retry_order_whatsapp(p_order uuid,p_kind text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('gestionar_pedidos') then
    raise exception 'No tienes permiso para reintentar avisos' using errcode='42501';
  end if;
  update public.order_whatsapp_outbox w
  set state='pending',attempt_id=null,provider_id=null,sender_id=null,error=null,updated_at=now()
  from public.orders o
  where w.order_id=p_order and o.id=w.order_id and o.branch_id=public.default_branch_id()
    and w.kind=p_kind and w.state='failed';
  return found;
end;
$$;
revoke all on function public.retry_order_whatsapp(uuid,text) from public, anon;
grant execute on function public.retry_order_whatsapp(uuid,text) to authenticated;

create function public.claim_order_whatsapp(p_order uuid default null)
returns setof public.order_whatsapp_outbox
language sql set search_path = '' as $$
  update public.order_whatsapp_outbox w
  set state='preparing',attempt_id=gen_random_uuid(),updated_at=now()
  where w.id=(select id from public.order_whatsapp_outbox
    where (p_order is null or order_id=p_order)
      and (state='pending' or (state='preparing' and updated_at<now()-interval '2 minutes'))
    order by created_at,id limit 1 for update skip locked)
  returning w.*;
$$;
revoke all on function public.claim_order_whatsapp(uuid) from public, anon, authenticated;
grant execute on function public.claim_order_whatsapp(uuid) to service_role;

create function public.order_whatsapp_payload(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('number',o.number,'customer',o.customer_name,'phone',o.customer_phone,
    'delivery',o.delivery_method,'fulfillment',o.status,'total',o.total,
    'payment',private.order_payment_summary(p_order),
    'confirmation',case when p.order_id is not null then to_jsonb(p) end,
    'items',(select jsonb_agg(jsonb_build_object('name',product_name,'size',variant_label,'quantity',quantity) order by id)
      from public.order_items where order_id=p_order)
  )
  from public.orders o left join private.order_payment_confirmations p on p.order_id=o.id where o.id=p_order;
$$;
revoke all on function public.order_whatsapp_payload(uuid) from public, anon, authenticated;
grant execute on function public.order_whatsapp_payload(uuid) to service_role;

create function public.record_order_whatsapp_status(p_attempt uuid,p_sender text,p_provider text,p_state text)
returns void language sql set search_path = '' as $$
  update public.order_whatsapp_outbox
  set provider_id=p_provider,state=p_state,updated_at=now(),
    error=case when p_state='failed' then 'WhatsApp informó que el aviso falló.' end
  where sender_id=p_sender and (p_attempt is null or attempt_id=p_attempt)
    and (provider_id=p_provider or (provider_id is null and p_attempt is not null))
    and (case p_state
      when 'sent' then state in ('sending','uncertain')
      when 'delivered' then state in ('sending','uncertain','sent','failed')
      when 'failed' then state in ('sending','uncertain','sent')
      else false end);
$$;
revoke all on function public.record_order_whatsapp_status(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.record_order_whatsapp_status(uuid,text,text,text) to service_role;
commit;
