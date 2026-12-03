-- Datos de ejemplo (desarrollo y pruebas). Marcas y productos son FICTICIOS.
-- Los usuarios de prueba por rol se crean con `npm run setup:dev`
-- (usa la API de administración de Supabase, no SQL sobre auth.users).

-- Configuración provisional del negocio -------------------------------------
update public.theme_settings set button_gradient = '{"from": "#f4f5f7", "to": "#8e9299", "angle": 135}' where id = 1;

update public.store_settings set
  description = 'Perfumería de autor, árabes y de diseñador. Venta al detalle y al por mayor.',
  phone = '809-000-0000',
  email = 'contacto@ejemplo.com',
  whatsapp_number = '18090000000',
  address = 'Av. Ejemplo #7, Santo Domingo, República Dominicana',
  directions = 'Frente al parque, segundo piso. (Dirección provisional)',
  map_url = 'https://www.google.com/maps?q=Santo+Domingo&output=embed',
  social_links = '{"instagram": "https://instagram.com/", "facebook": "https://facebook.com/", "tiktok": "https://tiktok.com/"}',
  shipping_zones = '[{"name": "Distrito Nacional", "cost": 200}, {"name": "Santo Domingo Este / Oeste / Norte", "cost": 300}, {"name": "Interior (envío por agencia)", "cost": 450}]',
  free_shipping_over = 5000,
  payment_methods = '["Efectivo", "Transferencia", "Tarjeta"]',
  bank_accounts = '[{"bank": "Banco Ejemplo", "holder": "Limen 7 Fragrances", "number": "000-000000-0", "type": "Corriente"}]',
  announcement = 'Envío gratis en compras desde RD$ 5,000',
  hero_title = 'The Art of Presence.',
  hero_subtitle = 'Fragancias que se quedan en la memoria.',
  policy_returns = 'Aceptamos cambios dentro de 7 días con el producto sellado y su factura. (Texto provisional)',
  policy_warranty = 'Garantizamos la autenticidad de cada fragancia. (Texto provisional)',
  policy_privacy = 'Solo usamos tu nombre, teléfono y dirección para procesar tu pedido. No compartimos tus datos. (Texto provisional)',
  policy_terms = 'Los precios pueden cambiar sin previo aviso. Los pedidos se confirman por WhatsApp. (Texto provisional)'
where id = 1;

-- Horario: lunes a sábado 9:00–13:00 y 15:00–19:00; domingo 10:00–14:00.
insert into public.business_hours (weekday, opens_at, closes_at)
select d, t.opens, t.closes
from generate_series(1, 6) d
cross join (values ('09:00'::time, '13:00'::time), ('15:00'::time, '19:00'::time)) t(opens, closes);

insert into public.business_hours (weekday, opens_at, closes_at) values (0, '10:00', '14:00');

insert into public.special_days (date, label, closed) values
  ('2026-12-25', 'Navidad', true),
  ('2027-01-01', 'Año Nuevo', true);

insert into public.special_days (date, label, closed, shifts) values
  ('2026-12-24', 'Nochebuena (horario especial)', false, '[{"opens": "09:00", "closes": "15:00"}]');

-- Catálogo -------------------------------------------------------------------
insert into public.categories (name, slug, sort_order) values
  ('Árabes', 'arabes', 1),
  ('Diseñador', 'disenador', 2),
  ('Nicho', 'nicho', 3);

insert into public.brands (name, slug) values
  ('Aurelia Parfums', 'aurelia-parfums'),
  ('Qasr Al Misk', 'qasr-al-misk'),
  ('Nordvik', 'nordvik'),
  ('Velmont', 'velmont');

with p(slug, name, brand, category, gender, conc, descr, top, heart, base, featured, sold) as (values
  ('noche-de-plata', 'Noche de Plata', 'aurelia-parfums', 'disenador', 'hombre', 'EDP',
    'Amaderado y especiado, elegante para la noche.',
    '{Bergamota,Pimienta rosa}', '{Lavanda,Cardamomo}', '{Vetiver,Ámbar,Cedro}', true, 42),
  ('corona-blanca', 'Corona Blanca', 'aurelia-parfums', 'disenador', 'mujer', 'EDP',
    'Floral blanco luminoso con fondo cremoso.',
    '{Pera,Mandarina}', '{Jazmín,Tuberosa}', '{Vainilla,Almizcle}', true, 37),
  ('oud-imperial', 'Oud Imperial', 'qasr-al-misk', 'arabes', 'unisex', 'Extrait',
    'Oud ahumado con rosa de Taif y azafrán.',
    '{Azafrán}', '{Rosa,Oud}', '{Pachulí,Incienso}', true, 58),
  ('ambar-del-desierto', 'Ámbar del Desierto', 'qasr-al-misk', 'arabes', 'unisex', 'EDP',
    'Ámbar cálido y dulce con toque de dátil.',
    '{Dátil,Canela}', '{Ámbar,Labdanum}', '{Benjuí,Vainilla}', false, 25),
  ('rosa-de-taif', 'Rosa de Taif', 'qasr-al-misk', 'arabes', 'mujer', 'EDP',
    'Rosa intensa con frutas rojas.',
    '{Frambuesa,Lichi}', '{Rosa de Taif}', '{Almizcle,Oud}', false, 19),
  ('fiordo-azul', 'Fiordo Azul', 'nordvik', 'disenador', 'hombre', 'EDT',
    'Fresco acuático para el día.',
    '{Limón,Notas marinas}', '{Salvia,Geranio}', '{Ambroxan,Cedro}', true, 66),
  ('bruma-nordica', 'Bruma Nórdica', 'nordvik', 'nicho', 'unisex', 'EDP',
    'Té verde, hierbas y madera limpia.',
    '{Té verde,Bergamota}', '{Iris,Romero}', '{Sándalo,Musgo}', false, 12),
  ('velvet-noir', 'Velvet Noir', 'velmont', 'nicho', 'unisex', 'Parfum',
    'Cuero suave y ciruela negra.',
    '{Ciruela,Pimienta negra}', '{Cuero,Rosa}', '{Pachulí,Haba tonka}', true, 31),
  ('seda-y-vainilla', 'Seda y Vainilla', 'velmont', 'disenador', 'mujer', 'EDP',
    'Gourmand suave de vainilla y almendra.',
    '{Almendra}', '{Heliotropo,Flor de azahar}', '{Vainilla,Haba tonka}', false, 28),
  ('cedro-real', 'Cedro Real', 'velmont', 'disenador', 'hombre', 'EDT',
    'Cítrico amaderado, versátil y limpio.',
    '{Pomelo,Menta}', '{Jengibre}', '{Cedro,Vetiver}', false, 9)
)
insert into public.products (slug, name, brand_id, category_id, gender, concentration, description,
  notes_top, notes_heart, notes_base, featured, sold_count)
select p.slug, p.name, b.id, c.id, p.gender, p.conc, p.descr,
  p.top::text[], p.heart::text[], p.base::text[], p.featured, p.sold
from p
join public.brands b on b.slug = p.brand
join public.categories c on c.slug = p.category;

-- Frascos: 100 ml (y 50 ml en algunos).
with v(product, sku, size, price) as (values
  ('noche-de-plata',     'L7-NDP-100', 100, 6500),
  ('noche-de-plata',     'L7-NDP-50',   50, 4200),
  ('corona-blanca',      'L7-CB-100',  100, 6900),
  ('corona-blanca',      'L7-CB-50',    50, 4500),
  ('oud-imperial',       'L7-OI-100',  100, 3800),
  ('ambar-del-desierto', 'L7-AD-100',  100, 2500),
  ('rosa-de-taif',       'L7-RT-100',  100, 2800),
  ('fiordo-azul',        'L7-FA-100',  100, 5900),
  ('bruma-nordica',      'L7-BN-100',  100, 8900),
  ('velvet-noir',        'L7-VN-100',  100, 9800),
  ('seda-y-vainilla',    'L7-SV-100',  100, 5400),
  ('cedro-real',         'L7-CR-100',  100, 4800)
)
insert into public.product_variants (product_id, sku, barcode, kind, size_ml, retail_price)
select p.id, v.sku, '74000000' || lpad(row_number() over ()::text, 5, '0'), 'bottle', v.size, v.price
from v join public.products p on p.slug = v.product;

-- Decants de 5 y 10 ml que descuentan del frasco de 100 ml.
insert into public.product_variants (product_id, sku, kind, size_ml, retail_price, source_variant_id, sort_order)
select pv.product_id, pv.sku || '-D' || d.ml, 'decant', d.ml,
       round(pv.retail_price / 100 * d.ml * d.factor / 50) * 50, pv.id, d.ml
from public.product_variants pv
join public.products p on p.id = pv.product_id
cross join (values (5, 1.8), (10, 1.6)) d(ml, factor)
where pv.kind = 'bottle' and pv.size_ml = 100
  and p.slug in ('noche-de-plata', 'oud-imperial', 'velvet-noir', 'bruma-nordica', 'fiordo-azul');

-- Oferta de ejemplo.
update public.product_variants set compare_at_price = 3200, retail_price = 2500
where sku = 'L7-AD-100';

-- Escalas mayoristas de ejemplo (solo visibles para mayoristas aprobados).
insert into public.price_tiers (variant_id, min_qty, max_qty, unit_price)
select pv.id, t.min_qty, t.max_qty, round(pv.retail_price * t.factor / 50) * 50
from public.product_variants pv
cross join (values (6, 11, 0.85), (12, 23, 0.78), (24, null, 0.72)) t(min_qty, max_qty, factor)
where pv.kind = 'bottle';

-- ===========================================================================
-- Fase 2 · Inventario de ejemplo (suplidores y empresas FICTICIOS)
-- Dos contenedores del mismo suplidor con costos distintos (para ver el
-- historial de costos) y una compra local. "Cedro Real" queda sin stock a
-- propósito para ver la etiqueta "Agotado" y la lista de espera.
-- ===========================================================================

insert into public.suppliers (name, contact_name, phone, country, currency_code, payment_terms) values
  ('Al Noor Trading (ficticio)', 'Contacto de prueba', '+971500000000', 'Emiratos Árabes Unidos', 'USD', '50% anticipo, 50% al embarque'),
  ('Distribuidora Caribe (ficticio)', 'Contacto de prueba', '8095550000', 'República Dominicana', 'DOP', 'Crédito 30 días');

-- Contenedor 1 (septiembre): USD a 58.50
insert into public.purchase_orders (supplier_id, container_number, order_date, currency_code, exchange_rate, notes)
select id, 'MSCU-0000001', '2026-09-10', 'USD', 58.5, 'Contenedor de ejemplo 1'
from public.suppliers where name = 'Al Noor Trading (ficticio)';

-- Contenedor 2 (noviembre): USD a 60.20 y precios del suplidor más altos
insert into public.purchase_orders (supplier_id, container_number, order_date, currency_code, exchange_rate, notes)
select id, 'MSCU-0000002', '2026-11-20', 'USD', 60.2, 'Contenedor de ejemplo 2'
from public.suppliers where name = 'Al Noor Trading (ficticio)';

-- Compra local en pesos
insert into public.purchase_orders (supplier_id, order_date, currency_code, exchange_rate, notes)
select id, '2026-10-05', 'DOP', 1, 'Compra local de ejemplo'
from public.suppliers where name = 'Distribuidora Caribe (ficticio)';

with i(container, sku, qty, cost, loc) as (values
  ('MSCU-0000001', 'L7-OI-100', 24, 18.00, 'Vitrina A'),
  ('MSCU-0000001', 'L7-AD-100', 24, 11.50, 'Vitrina A'),
  ('MSCU-0000001', 'L7-RT-100', 12, 13.00, 'Vitrina A'),
  ('MSCU-0000001', 'L7-VN-100', 6,  52.00, 'Estante 2'),
  ('MSCU-0000001', 'L7-BN-100', 6,  47.00, 'Estante 2'),
  ('MSCU-0000002', 'L7-OI-100', 24, 21.00, 'Bodega'),
  ('MSCU-0000002', 'L7-AD-100', 12, 11.50, 'Bodega'),
  ('MSCU-0000002', 'L7-VN-100', 6,  55.00, 'Bodega')
)
insert into public.purchase_items (purchase_order_id, variant_id, quantity, supplier_unit_cost, location)
select po.id, v.id, i.qty, i.cost, i.loc
from i
join public.purchase_orders po on po.container_number = i.container
join public.product_variants v on v.sku = i.sku;

with i(sku, qty, cost, loc) as (values
  ('L7-NDP-100', 8, 3400, 'Estante 1'),
  ('L7-NDP-50',  6, 2300, 'Estante 1'),
  ('L7-CB-100',  6, 3600, 'Estante 1'),
  ('L7-CB-50',   4, 2450, 'Estante 1'),
  ('L7-FA-100', 10, 3000, 'Estante 1'),
  ('L7-SV-100',  5, 2800, 'Estante 1')
)
insert into public.purchase_items (purchase_order_id, variant_id, quantity, supplier_unit_cost, location)
select po.id, v.id, i.qty, i.cost, i.loc
from i
join public.purchase_orders po on po.notes = 'Compra local de ejemplo'
join public.product_variants v on v.sku = i.sku;

insert into public.purchase_costs (purchase_order_id, kind, description, amount, currency_code)
select po.id, c.kind, c.descr, c.amount, c.cur
from public.purchase_orders po
join (values
  ('MSCU-0000001', 'flete',      'Flete marítimo',     420,   'USD'),
  ('MSCU-0000001', 'aduana',     'Impuestos y aduana', 38000, 'DOP'),
  ('MSCU-0000001', 'transporte', 'Puerto a tienda',    6500,  'DOP'),
  ('MSCU-0000002', 'flete',      'Flete marítimo',     480,   'USD'),
  ('MSCU-0000002', 'aduana',     'Impuestos y aduana', 31000, 'DOP'),
  ('MSCU-0000002', 'transporte', 'Puerto a tienda',    6500,  'DOP')
) c(container, kind, descr, amount, cur) on c.container = po.container_number;

-- Recibir en orden cronológico (los lotes quedan con su fecha de compra).
select private.receive_purchase_order(id) from public.purchase_orders where notes = 'Contenedor de ejemplo 1';
select private.receive_purchase_order(id) from public.purchase_orders where notes = 'Compra local de ejemplo';
select private.receive_purchase_order(id) from public.purchase_orders where notes = 'Contenedor de ejemplo 2';

update public.stock_lots l
set received_at = (po.order_date + time '10:00') at time zone 'America/Santo_Domingo'
from public.purchase_orders po
where po.id = l.purchase_order_id;

-- Stock mínimo para alertas de reposición.
update public.product_variants set min_stock = 4 where kind = 'bottle';
