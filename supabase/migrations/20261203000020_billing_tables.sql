-- 020 · Facturación: caja, facturas, consumo por lote, pagos y devoluciones.
--
-- Reglas:
--   * Nada se borra: las facturas se anulan y las devoluciones generan nota.
--   * Numeración sin saltos (F-000001, D-000001) con un contador por sucursal
--     que se bloquea en la misma transacción de la venta: si la venta falla, el
--     número no se consume; dos ventas simultáneas esperan su turno.
--   * Las tablas solo se escriben con funciones (021). El cliente solo lee.
--   * invoice_item_lots (costos) no se concede a ningún rol de cliente.

-- Impuestos y ticket --------------------------------------------------------------
alter table public.store_settings
  add column tax_rate numeric(5, 2) not null default 18 check (tax_rate >= 0 and tax_rate <= 100),
  add column prices_include_tax boolean not null default true,
  add column ticket_width smallint not null default 80 check (ticket_width in (58, 80)),
  add column ticket_footer text default 'Gracias por su compra. The Art of Presence.';

-- Contadores sin saltos ---------------------------------------------------------------
create table public.document_counters (
  branch_id uuid not null references public.branches (id),
  doc_type text not null check (doc_type in ('invoice', 'credit_note')),
  prefix text not null,
  last_value bigint not null default 0 check (last_value >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (branch_id, doc_type)
);

insert into public.document_counters (branch_id, doc_type, prefix)
select id, t.doc_type, t.prefix
from public.branches, (values ('invoice', 'F-'), ('credit_note', 'D-')) as t (doc_type, prefix);

-- Una sucursal nueva recibe sus contadores.
create or replace function public.branch_counters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.document_counters (branch_id, doc_type, prefix)
  values (new.id, 'invoice', 'F-'), (new.id, 'credit_note', 'D-')
  on conflict do nothing;
  return new;
end;
$$;
create trigger branches_counters after insert on public.branches
  for each row execute function public.branch_counters();

-- Sesiones de caja -----------------------------------------------------------------
create sequence public.cash_session_seq;

create table public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default 'CJ-' || lpad(nextval('public.cash_session_seq')::text, 6, '0'),
  branch_id uuid not null references public.branches (id) default public.default_branch_id(),
  status text not null default 'open' check (status in ('open', 'closed')),
  opened_by uuid not null references public.profiles (id),
  opened_at timestamptz not null default now(),
  opening_amount numeric(12, 2) not null check (opening_amount >= 0),
  closed_by uuid references public.profiles (id),
  closed_at timestamptz,
  expected_cash numeric(12, 2),
  counted_cash numeric(12, 2) check (counted_cash is null or counted_cash >= 0),
  difference numeric(12, 2),
  -- Resumen congelado al cerrar: { cash, transfer, card, refunds, sales_count, sales_total, credit_total }
  summary jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'open') = (closed_at is null))
);

-- Una caja abierta por usuario y sucursal.
create unique index cash_sessions_one_open on public.cash_sessions (opened_by, branch_id) where status = 'open';
create index cash_sessions_opened_idx on public.cash_sessions (opened_at desc);

-- Facturas -------------------------------------------------------------------------
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  branch_id uuid not null references public.branches (id) default public.default_branch_id(),
  cash_session_id uuid references public.cash_sessions (id),
  order_id uuid references public.orders (id),   -- un pedido anulado se puede volver a facturar
  customer_id uuid references public.customers (id),
  customer_name text not null default 'Consumidor final',
  customer_phone text,
  -- Preparado para comprobantes fiscales (NCF / e-CF) en una fase posterior.
  customer_rnc text,
  fiscal_type text,
  ncf text,
  price_list text not null default 'retail' check (price_list in ('retail', 'wholesale')),
  status text not null default 'issued' check (status in ('issued', 'voided')),
  currency_code text not null default 'DOP',
  subtotal numeric(12, 2) not null check (subtotal >= 0),            -- suma de líneas (ya con su descuento)
  line_discount_total numeric(12, 2) not null default 0 check (line_discount_total >= 0),
  invoice_discount numeric(12, 2) not null default 0 check (invoice_discount >= 0),
  discount_reason text,
  discount_by uuid references public.profiles (id),
  shipping_cost numeric(12, 2) not null default 0 check (shipping_cost >= 0),   -- envío del pedido: sin ITBIS
  tax_rate numeric(5, 2) not null default 0,
  prices_include_tax boolean not null default true,
  tax_total numeric(12, 2) not null default 0 check (tax_total >= 0),
  total numeric(12, 2) not null check (total >= 0),
  paid_total numeric(12, 2) not null default 0 check (paid_total >= 0),
  refunded_total numeric(12, 2) not null default 0 check (refunded_total >= 0),
  balance numeric(12, 2) not null default 0 check (balance >= 0),    -- crédito pendiente
  change_given numeric(12, 2) not null default 0 check (change_given >= 0),
  notes text,
  cashier_id uuid not null references public.profiles (id),
  voided_at timestamptz,
  voided_by uuid references public.profiles (id),
  void_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (balance = total - refunded_total - paid_total),
  check ((status = 'voided') = (voided_at is not null))
);

create index invoices_created_idx on public.invoices (branch_id, created_at desc);
create index invoices_session_idx on public.invoices (cash_session_id);
create index invoices_customer_idx on public.invoices (customer_id);
create index invoices_order_idx on public.invoices (order_id);
create index invoices_balance_idx on public.invoices (balance) where balance > 0 and status = 'issued';

alter table public.orders add column invoice_id uuid unique references public.invoices (id);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id),
  line_no smallint not null,
  variant_id uuid not null references public.product_variants (id),
  sku text not null,
  product_name text not null,
  variant_label text not null,
  -- unit: frascos o decants; ml: mililitros sueltos de un frasco madre.
  sale_unit text not null default 'unit' check (sale_unit in ('unit', 'ml')),
  quantity numeric(10, 2) not null check (quantity > 0),
  list_price numeric(12, 2) not null check (list_price >= 0),   -- precio detalle por unidad/ml
  unit_price numeric(12, 2) not null check (unit_price >= 0),   -- precio aplicado (detalle o escala)
  discount numeric(12, 2) not null default 0 check (discount >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  returned_quantity numeric(10, 2) not null default 0 check (returned_quantity >= 0 and returned_quantity <= quantity),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (invoice_id, line_no),
  check (sale_unit = 'ml' or quantity = trunc(quantity))
);

create index invoice_items_invoice_idx on public.invoice_items (invoice_id);
create index invoice_items_variant_idx on public.invoice_items (variant_id);

-- De qué lote salió cada línea y a qué costo (PEPS). Puede haber varios por línea.
create table public.invoice_item_lots (
  id uuid primary key default gen_random_uuid(),
  invoice_item_id uuid not null references public.invoice_items (id),
  lot_id uuid not null references public.stock_lots (id),
  quantity_ml numeric(12, 2) not null check (quantity_ml > 0),
  unit_cost numeric(14, 4) not null,   -- costo real por frasco del lote
  cost numeric(14, 4) not null,        -- costo de lo que salió
  returned_ml numeric(12, 2) not null default 0 check (returned_ml >= 0 and returned_ml <= quantity_ml),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index invoice_item_lots_item_idx on public.invoice_item_lots (invoice_item_id);
create index invoice_item_lots_lot_idx on public.invoice_item_lots (lot_id);

-- Pagos (los reembolsos son montos negativos) ----------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id),
  branch_id uuid not null references public.branches (id) default public.default_branch_id(),
  cash_session_id uuid references public.cash_sessions (id),
  kind text not null default 'payment' check (kind in ('payment', 'refund')),
  method text not null check (method in ('cash', 'transfer', 'card')),
  amount numeric(12, 2) not null check (amount <> 0),
  tendered numeric(12, 2),   -- efectivo recibido (para el vuelto)
  reference text,
  received_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'payment') = (amount > 0))
);

create index payments_invoice_idx on public.payments (invoice_id);
create index payments_session_idx on public.payments (cash_session_id);
create index payments_created_idx on public.payments (created_at desc);

-- Notas de devolución ---------------------------------------------------------------
create table public.credit_notes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  branch_id uuid not null references public.branches (id) default public.default_branch_id(),
  invoice_id uuid not null references public.invoices (id),
  reason text not null check (char_length(reason) between 3 and 300),
  total numeric(12, 2) not null check (total >= 0),
  applied_to_balance numeric(12, 2) not null default 0 check (applied_to_balance >= 0),
  refund_amount numeric(12, 2) not null default 0 check (refund_amount >= 0),
  refund_method text check (refund_method in ('cash', 'transfer', 'card')),
  cash_session_id uuid references public.cash_sessions (id),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index credit_notes_invoice_idx on public.credit_notes (invoice_id);

create table public.credit_note_items (
  id uuid primary key default gen_random_uuid(),
  credit_note_id uuid not null references public.credit_notes (id),
  invoice_item_id uuid not null references public.invoice_items (id),
  quantity numeric(10, 2) not null check (quantity > 0),
  amount numeric(12, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index credit_note_items_note_idx on public.credit_note_items (credit_note_id);

-- Triggers ---------------------------------------------------------------------------
create trigger document_counters_updated_at before update on public.document_counters
  for each row execute function public.set_updated_at();
create trigger cash_sessions_updated_at before update on public.cash_sessions
  for each row execute function public.set_updated_at();
create trigger invoices_updated_at before update on public.invoices
  for each row execute function public.set_updated_at();
create trigger invoice_items_updated_at before update on public.invoice_items
  for each row execute function public.set_updated_at();
create trigger invoice_item_lots_updated_at before update on public.invoice_item_lots
  for each row execute function public.set_updated_at();

-- Nada de esto se borra.
create trigger cash_sessions_no_delete before delete on public.cash_sessions
  for each row execute function public.prevent_delete();
create trigger invoices_no_delete before delete on public.invoices
  for each row execute function public.prevent_delete();
create trigger invoice_items_no_delete before delete on public.invoice_items
  for each row execute function public.prevent_delete();
create trigger invoice_item_lots_no_delete before delete on public.invoice_item_lots
  for each row execute function public.prevent_delete();
-- Pagos y notas de devolución: solo se agregan.
create trigger payments_append_only before update or delete on public.payments
  for each row execute function public.prevent_change();
create trigger credit_notes_append_only before update or delete on public.credit_notes
  for each row execute function public.prevent_change();
create trigger credit_note_items_append_only before update or delete on public.credit_note_items
  for each row execute function public.prevent_change();

-- Auditoría: anulaciones (cambios de factura), devoluciones y cierres de caja.
create trigger audit_invoices after update on public.invoices
  for each row execute function public.audit_trigger();
create trigger audit_credit_notes after insert on public.credit_notes
  for each row execute function public.audit_trigger();
create trigger audit_cash_sessions after insert or update on public.cash_sessions
  for each row execute function public.audit_trigger();

-- RLS y privilegios -------------------------------------------------------------------
alter table public.document_counters enable row level security;
alter table public.cash_sessions enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.invoice_item_lots enable row level security;
alter table public.payments enable row level security;
alter table public.credit_notes enable row level security;
alter table public.credit_note_items enable row level security;

revoke all on public.document_counters, public.cash_sessions, public.invoices, public.invoice_items,
  public.invoice_item_lots, public.payments, public.credit_notes, public.credit_note_items
  from anon, authenticated;
revoke all on sequence public.cash_session_seq from anon, authenticated;
revoke execute on function public.branch_counters() from public, anon, authenticated;

-- Solo lectura desde el cliente; todo se escribe con las funciones de la 021.
grant select on public.cash_sessions, public.invoices, public.invoice_items, public.payments,
  public.credit_notes, public.credit_note_items to authenticated;

-- Caja: cada quien ve las suyas; quien ve reportes o anula facturas ve todas.
create policy cash_sessions_read on public.cash_sessions for select to authenticated
  using (
    opened_by = auth.uid()
    or public.has_permission('ver_reportes')
    or public.has_permission('anular_facturas')
  );

-- Facturas: el personal del POS; el cliente ve las suyas.
create policy invoices_read on public.invoices for select to authenticated
  using (
    public.has_permission('usar_pos')
    or public.has_permission('ver_reportes')
    or exists (select 1 from public.customers c where c.id = customer_id and c.user_id = auth.uid())
  );
create policy invoice_items_read on public.invoice_items for select to authenticated
  using (exists (select 1 from public.invoices i where i.id = invoice_id));
create policy payments_read on public.payments for select to authenticated
  using (exists (select 1 from public.invoices i where i.id = invoice_id));
create policy credit_notes_read on public.credit_notes for select to authenticated
  using (exists (select 1 from public.invoices i where i.id = invoice_id));
create policy credit_note_items_read on public.credit_note_items for select to authenticated
  using (exists (select 1 from public.credit_notes n where n.id = credit_note_id));

-- document_counters e invoice_item_lots: sin políticas ni privilegios.
