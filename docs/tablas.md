# Tablas (Fases 1 a 4)

Esquema `public`. Todas tienen RLS. Las reglas exactas están en
`supabase/migrations/20261203000011_rls_policies.sql` y se prueban en `tests/db/rls.test.ts`.

| Tabla / vista                        | Para qué sirve                                                                     | Migración |
| ------------------------------------ | ---------------------------------------------------------------------------------- | --------- |
| `branches`                           | Sucursales. Por ahora solo `principal`. Preparada para el POS                      | 002       |
| `roles`                              | Cliente, mayorista, cajero, admin y propietario, con su nivel                      | 003       |
| `permissions`                        | Permisos finos (`usar_pos`, `editar_precios`…)                                     | 003       |
| `role_permissions`                   | Permisos que da cada rol                                                           | 003       |
| `profiles`                           | Datos del usuario: nombre, teléfono, correo, activo. Se crea al registrarse        | 003       |
| `user_roles`                         | Roles de cada usuario                                                              | 003       |
| `user_permissions`                   | Permisos extra concedidos a un usuario                                             | 003       |
| `audit_log`                          | Quién cambió qué y cuándo (roles, permisos, precios, configuración)                | 004       |
| `store_settings`                     | Fila única: nombre, WhatsApp, redes, zonas de envío, métodos de pago, políticas    | 005       |
| `theme_settings`                     | Fila única: colores, fuentes, botones, logo, favicon, imagen principal             | 006       |
| `business_hours`                     | Turnos semanales. Admite varios turnos por día                                     | 007       |
| `special_days`                       | Feriados y días con horario distinto                                               | 007       |
| `brands` / `categories`              | Marcas y categorías                                                                | 008       |
| `products`                           | Perfume: nombre, marca, género, concentración, notas olfativas                     | 008       |
| `product_variants`                   | Presentaciones con SKU y precio: frasco o decant, en ml                            | 008       |
| `price_tiers`                        | Precio por volumen (mayoreo) por variante                                          | 008       |
| `catalog_products` (vista)           | Catálogo público listo para mostrar: precio mínimo, variantes, texto de búsqueda   | 008       |
| `rate_limit_hits`                    | Contador del límite de pedidos. Solo la usa la base                                | 009       |
| `customers`                          | Clientes que han hecho pedidos (por teléfono)                                      | 010       |
| `orders`                             | Pedido con número `L7-000001`, estado, totales y envío                             | 010       |
| `order_items`                        | Líneas del pedido con el precio congelado                                          | 010       |
| `order_events`                       | Historial de cambios de estado y notas                                             | 010       |
| `suppliers`                          | Suplidores: contacto, país, moneda, condiciones de pago                            | 016       |
| `purchase_orders`                    | Compra o contenedor `C-000001`: moneda, tasa, estado (borrador/recibida)           | 016       |
| `purchase_items`                     | Frascos de la compra con su costo en la moneda del suplidor                        | 016       |
| `purchase_costs`                     | Flete, aduana, transporte, impuestos… que se reparten entre las unidades           | 016       |
| `import_jobs`                        | Cada importación de Excel/CSV, para poder revertirla                               | 016       |
| `stock_lots`                         | Lotes `LT-000001` en ml, con costo real y fecha de entrada (base de PEPS)          | 016       |
| `stock_movements`                    | Movimientos de inventario. Solo se agregan, nunca se editan ni borran              | 016       |
| `waitlist`                           | "Avísame cuando llegue" por variante y teléfono                                    | 016       |
| `inventory_levels` (vista)           | Existencias por frasco: unidades, ml abiertos, mínimo. Solo personal               | 017       |
| `lot_costs` (vista)                  | Costo por lote, cambio contra el lote anterior y margen. Requiere `ver_costos`     | 017       |
| `variant_costs` (vista)              | Costo promedio ponderado y valor del inventario. Requiere `ver_costos`             | 017       |
| `document_counters`                  | Numeración sin saltos por sucursal: F-000001 (facturas) y D-000001 (devoluciones)  | 020       |
| `cash_sessions`                      | Caja por cajero y turno `CJ-000001`: fondo, esperado, contado, diferencia          | 020       |
| `invoices`                           | Factura: cliente, RNC, totales, ITBIS, envío, pagado, saldo a crédito, anulación   | 020       |
| `invoice_items`                      | Líneas con precio congelado; por unidad o por ml sueltos                           | 020       |
| `invoice_item_lots`                  | De qué lote salió cada línea y a qué costo (PEPS). Nunca llega al navegador        | 020       |
| `payments`                           | Pagos (efectivo, transferencia, tarjeta) y reembolsos en negativo. Solo se agregan | 020       |
| `credit_notes` / `credit_note_items` | Notas de devolución con lo que rebajó del saldo y lo reembolsado                   | 020       |
| `invoice_margins` (vista)            | Venta neta, costo PEPS y ganancia por factura. Requiere `ver_costos`               | 021       |
| `invoice_item_margins` (vista)       | Lo mismo por línea. Requiere `ver_costos`                                          | 021       |
| `wholesale_applications`             | Solicitudes de cuenta mayorista: negocio, contacto, estado y revisión              | 022       |
| `customer_receivables` (vista)       | Saldo, vencido y antigüedad por cliente (al día, 1–30, 31–60, 61–90, +90)          | 022       |

En la 022, `customers` gana `business_name`, `credit_limit` y `credit_days`, e `invoices` gana `due_date`.

## Funciones principales

| Función                              | Uso                                                                 |
| ------------------------------------ | ------------------------------------------------------------------- |
| `create_order(jsonb)`                | Crea el pedido recalculando precios. Solo la llama el servidor      |
| `save_product(jsonb)`                | Guarda el producto y sus variantes en una transacción               |
| `save_business_hours(jsonb)`         | Reemplaza el horario completo en una transacción                    |
| `my_access()`                        | Nivel, roles y permisos del usuario actual                          |
| `has_permission(text)`               | Comprueba un permiso. La usan las reglas RLS                        |
| `receive_purchase_order(uuid)`       | Recibe la compra: crea los lotes con el costo real                  |
| `adjust_stock(...)`                  | Ajuste con motivo (merma, rotura, regalo…). Queda auditado          |
| `set_stock_count(...)`               | Conteo físico: registra la diferencia como ajuste                   |
| `variant_available(uuid)`            | Unidades disponibles. Pública, sin exponer costos                   |
| `import_inventory(jsonb)`            | Asistente de importación: crea productos y lotes iniciales          |
| `revert_import(uuid)`                | Deshace una importación si sus lotes no se han movido               |
| `join_waitlist(jsonb)`               | Lista de espera con límite por IP y teléfono. Solo el servidor      |
| `open_cash_session(numeric, text)`   | Abre la caja del usuario con su fondo                               |
| `close_cash_session(numeric, text)`  | Cierra la caja: esperado contra contado                             |
| `cash_session_report(uuid)`          | Resumen de una caja por método de pago                              |
| `create_invoice(jsonb)`              | Venta completa en una transacción: precios, PEPS, pagos, número     |
| `add_invoice_payment(...)`           | Abono a una factura con saldo                                       |
| `void_invoice(uuid, text)`           | Anula: todo vuelve a su lote y se reembolsa. Pide `anular_facturas` |
| `return_invoice_items(jsonb)`        | Devolución parcial con nota D-000001                                |
| `pos_search(text, int)`              | Búsqueda del POS por código de barras, SKU, nombre o marca          |
| `apply_wholesale(jsonb)`             | Solicitud de cuenta mayorista del usuario actual                    |
| `review_wholesale_application(...)`  | Aprueba (rol, ficha, crédito) o rechaza. Pide `gestionar_clientes`  |
| `set_customer_wholesale(uuid, bool)` | Cambia un cliente a mayorista o detalle                             |
| `add_customer_payment(...)`          | Abono a la cuenta del cliente, primero a lo que vence antes         |

Funciones internas (esquema `private`, no expuesto): `consume_stock` (PEPS), `restore_stock`, `weighted_cost`,
`add_lot`, `next_document_number`, `restore_item`, `refund_payments`, `session_report`, `variant_price`,
`user_is_wholesale`, `set_wholesale`.

## Storage

| Bucket          | Público | Uso                                                                          |
| --------------- | ------- | ---------------------------------------------------------------------------- |
| `public-assets` | Sí      | Logo, favicon, banners e imágenes de productos. Solo el personal puede subir |
| `private-docs`  | No      | Documentos internos (Fase 2 en adelante)                                     |
