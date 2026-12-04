# Decisiones de arquitectura

Registro breve de decisiones tomadas y su motivo. Añade una entrada nueva en lugar de editar las anteriores.

## 2026-12-03 · Fase 1

### Los pedidos solo se crean desde `POST /api/pedidos`

El navegador nunca inserta en `orders`. La ruta:

1. valida con Zod, incluido un campo trampa para bots;
2. calcula si la tienda está abierta con la misma función que muestra el aviso (`getStoreStatus`);
3. llama a la función `create_order` con la llave de servidor.

`create_order` vuelve a leer precios, existencias y envío desde la base. Lo que mande el cliente en precios se ignora.
El límite es de 5 pedidos por cada 10 minutos, por IP (guardada con hash y sal) y por teléfono.

### Escala de grises solo en la tienda

Cuando la tienda está cerrada, la clase `store-closed` en `<html>` aplica `grayscale(1)`. Solo afecta a la tienda
pública: el panel mantiene sus colores para que el personal distinga estados y alertas.

### "Agotado" y lista de espera, en la Fase 2

Sin inventario por lotes no hay existencias fiables. En la Fase 1 un producto se muestra o se oculta con el interruptor
"Activo". El aviso de "Agotado" se calculará desde los lotes en la Fase 2.

### Categoría y género son campos distintos

`categories` es libre (Árabes, Nicho, Diseñador…). `gender` es fijo (`hombre`, `mujer`, `unisex`). Así se puede
filtrar por ambos sin mezclar conceptos.

### Permisos finos por usuario (`user_permissions`)

Además de los permisos de su rol, a un usuario se le pueden conceder permisos extra, por ejemplo un cajero que sí puede
dar descuentos. `has_permission()` devuelve verdadero si el permiso viene del rol o de esa concesión. Para quitar un
permiso que da el rol hay que cambiar el rol del usuario. Solo el propietario
puede crear o quitar administradores, y la base impide quitar al último propietario.

### Pruebas de base de datos con PGlite

No hay Docker en el equipo de desarrollo. Las migraciones se aplican sobre PGlite (Postgres en WebAssembly) con una capa
mínima que imita Supabase: los roles `anon`, `authenticated` y `service_role`, `auth.uid()` y los esquemas `storage` y
`realtime`. Así se prueban RLS y las funciones en cada `npm test`, sin red.
`tests/integration` repite lo esencial contra el Supabase real.

### Dinero en `numeric`, cálculo en centavos enteros

En la base los montos son `numeric(12,2)`. En el navegador se suman en centavos enteros para evitar errores de redondeo.
El total oficial siempre es el que devuelve la base.

### Hora de Santo Domingo en todas partes

El horario se evalúa con `America/Santo_Domingo`, no con la hora del teléfono del cliente. Se usa `Intl` y no hacen
falta librerías de fechas.

### Tema guardado en la base, aplicado como variables CSS

Los colores, las fuentes y el estilo de botón viven en `theme_settings`. Se inyectan en `<head>` como variables CSS,
sin parpadeo. Al guardar se corrige el contraste automáticamente (WCAG AA). El logo y el favicon se suben desde el panel,
y los íconos de la app (`/pwa-icon/*`) se generan a partir de ese logo.

### Datos públicos en caché con etiquetas

La configuración, el tema, el horario y el catálogo usan `'use cache'` con `cacheTag`. Las acciones del panel llaman a
`updateTag` al guardar, así que los cambios se ven de inmediato sin consultar la base en cada visita.

### Guardado atómico de productos y horario

`save_product` y `save_business_hours` son funciones SQL con `SECURITY INVOKER`: corren con los permisos del usuario,
así que RLS sigue aplicando. Todo se guarda en una sola transacción y, si algo falla, no queda nada a medias.

## Fase 2 — Inventario

### Existencias en ml por lote

Cada lote guarda tamaño del frasco, ml iniciales y ml restantes. Los frascos completos son `ml restantes ÷ tamaño`.
Así un decant descuenta ml del frasco madre sin crear productos aparte. Los decants toman primero de frascos ya
abiertos y luego siguen PEPS; los frascos enteros se venden siempre por PEPS (el lote más antiguo primero).

### Costo real y PEPS

Costo real por unidad = costo del suplidor × tasa + (flete, aduana, transporte, impuestos…) ÷ unidades de la compra.
La utilidad se calcula con el costo de los lotes consumidos (PEPS). Ejemplo verificado en las pruebas: lote A 10 a
RD$ 1,000 y lote B 10 a RD$ 1,200; vender 10 a RD$ 1,800 da **RD$ 8,000** de utilidad con PEPS (RD$ 7,000 con
promedio ponderado). El promedio ponderado se muestra solo como referencia.

### Los costos nunca llegan al navegador del cliente ni del cajero

Las columnas de costo de `stock_lots` no tienen permiso de lectura para usuarios normales. Los costos solo se ven en
las vistas `lot_costs` y `variant_costs`, que filtran con `has_permission('ver_costos')`. La tienda solo recibe
"disponible / agotado".

### Funciones internas en un esquema privado

La lógica que mueve existencias (`consume_stock`, `restore_stock`…) vive en el esquema `private`, que la API no
expone. Solo se llama desde funciones públicas que revisan permisos primero. Toda función nueva revoca `EXECUTE` a
`public`, `anon` y `authenticated` y lo concede solo a quien la necesita.

### Movimientos inmutables y auditados

`stock_movements` no se puede editar ni borrar. Los ajustes y reversiones también quedan en `audit_log`. Una compra
recibida ya no se puede modificar.

### Importación

El asistente acepta Excel (.xlsx) y CSV, valida cada fila antes de enviar y muestra errores como "Fila N: …". Crea
marcas, categorías, suplidores, productos y variantes que falten. Si el SKU ya existe, no cambia su precio: solo
agrega el lote. Una importación se puede revertir mientras sus lotes no tengan ventas ni ajustes.

### Pedidos web y existencias

Un pedido web se rechaza si no hay unidades (`out_of_stock`), pero todavía **no reserva** existencias: se
descuentan al confirmar la venta (POS, Fase 3). Las etiquetas con código de barras también quedan para la Fase 3.

## Fase 3 — Facturación y punto de venta

### Una sola función para vender

`create_invoice` hace toda la venta en una transacción: toma los precios de la base (detalle o escala mayorista),
valida descuentos y pagos, saca el stock con PEPS (`consume_stock`, con bloqueo de lotes) y guarda en
`invoice_item_lots` el lote y el costo de cada línea. Si algo falla, no se guarda nada. El navegador solo calcula una
vista previa con las mismas reglas (`ticket-math.ts`, probado contra los mismos casos).

### Numeración sin saltos

Las secuencias de PostgreSQL dejan huecos cuando una transacción falla. Por eso facturas (F-000001) y devoluciones
(D-000001) usan un contador por sucursal (`document_counters`) que se incrementa dentro de la misma transacción de la
venta. La fila queda bloqueada hasta que la venta termina: dos ventas simultáneas esperan su turno y una venta fallida no
consume número. La prueba `tests/integration/concurrency.integration.test.ts` lo comprueba contra Supabase real (solo
con `L7_WRITE_TESTS=1`, porque crea facturas que no se pueden borrar).

### Caja por cajero

Cada cajero abre su propia caja (una abierta a la vez). Efectivo esperado = fondo + cobros en efectivo − reembolsos en
efectivo. Al cerrar se congela el resumen y la diferencia contra lo contado. Sin caja abierta no se puede facturar ni
devolver efectivo.

### Pagos, crédito y vuelto

Se aceptan pagos mixtos. Tarjeta y transferencia no pueden pasar del total; el efectivo de más se devuelve como vuelto
(se guarda lo recibido y lo aplicado). Lo que no se paga queda como saldo a crédito y exige un cliente registrado (si el
cajero escribe uno nuevo con teléfono, se registra al facturar). Los abonos se registran en la caja de quien cobra.

### Anulaciones y devoluciones

Nada se borra. Anular devuelve todo al **lote original** y reembolsa por método lo cobrado. Una devolución parcial crea una
nota D-000001: lo devuelto rebaja primero el saldo a crédito y el resto se reembolsa. El monto reparte el descuento
general y el impuesto agregado; el envío no se reembolsa. Una factura con devoluciones ya no se anula completa (se
devuelve el resto). Ambas cosas piden el permiso `anular_facturas` y quedan en `audit_log`.

### ITBIS y comprobantes fiscales

ITBIS configurable (18 % por defecto) e incluido en el precio por defecto; se desglosa en cada factura. El envío va aparte
y sin ITBIS. Las facturas ya guardan RNC del cliente, tipo de comprobante y NCF (vacíos) para integrar e-CF más adelante
con un proveedor autorizado. El ticket dice "Comprobante interno, sin valor fiscal".

### Decants y ml sueltos

Un decant se vende como su propia variante (descuenta sus ml del frasco madre). Además se pueden vender ml sueltos de un
frasco: el precio por ml es el precio del frasco ÷ sus ml.

### Pedidos web

"Facturar en el punto de venta" carga el pedido en el ticket (productos, cliente y envío). Al facturar, el pedido queda
enlazado a la factura; si era retiro en tienda pasa a "Entregado". Si la factura se anula, el pedido se puede volver a
facturar.

### Ticket y PDF

El ticket se imprime desde el navegador en 58 u 80 mm (`@page` del tamaño del papel, letra monoespaciada, blanco y
negro). El PDF se genera en el servidor con pdf-lib (Helvetica; los caracteres fuera de WinAnsi se omiten) y en el
celular se comparte directo a WhatsApp con el menú del sistema.

### Escala mayorista (POS y tienda)

La escala se elige con el **total de unidades** del ticket o del pedido, mezclando productos; cada producto usa sus
propias escalas. Así un revendedor que lleva 4 de un perfume y 2 de otro ya está en la escala de 6. La regla vive en
`private.variant_price` (base) y en `src/lib/pricing.ts` (vista previa); los ml sueltos y decants no tienen escala.

## Fase 4: mayoreo y crédito

### Cuentas mayoristas con aprobación

Un cliente con cuenta llena la solicitud (`/mayoreo/solicitud`, con trampa para bots y límite de 3 por día). Quien tiene
`gestionar_clientes` la aprueba o rechaza: al aprobar, el usuario recibe el rol mayorista y se crea o actualiza su
ficha de cliente, con crédito opcional. El aviso al cliente se envía por WhatsApp desde el panel (sin API de pago).

### Quién ve los precios por volumen

RLS de `price_tiers` decide: mayoristas aprobados y personal, o todos si el dueño activa
`store_settings.wholesale_public`. Los demás ven la página de `/mayoreo` como invitación a solicitar cuenta.
`create_order` repite la comprobación (`wholesale_not_allowed`) y exige el mínimo `wholesale_min_qty`.

### Carrito mayorista separado

El pedido mayorista usa su propio carrito (`limen7-carrito-mayoreo`) para no mezclar precios de detalle y de volumen.
El precio por unidad se recalcula en vivo con el total de unidades; la base vuelve a calcularlo al crear el pedido.

### Crédito

`customers.credit_limit`: vacío = sin tope, 0 = sin crédito. Solo `gestionar_clientes` cambia tipo, límite o días (un
trigger lo impide a los demás aunque puedan editar el resto de la ficha) y cada cambio queda auditado.
`create_invoice` bloquea la venta si el saldo nuevo pasa del límite y pone `due_date = hoy + credit_days`.

### Cobros y antigüedad

`add_customer_payment` aplica un abono a las facturas con saldo empezando por la que vence antes. La vista
`customer_receivables` agrupa saldos en al día, 1–30, 31–60, 61–90 y más de 90 días según el vencimiento; el cliente ve
solo su propio estado de cuenta en `/cuenta`.

### Diseño de la tienda ligado al tema

El diseño de inicio y catálogo (`src/features/tienda/storefront.module.css`) no lleva colores fijos: todo sale de las
variables del tema (o de `color-mix()` sobre ellas), así que cambiar los colores, el degradado de botones o la
tipografía en **Admin → Marca y colores** cambia también estas páginas. La prueba `storefront-css.test.ts` falla si
alguien vuelve a escribir un color fijo. En PC el catálogo usa 4 columnas.
