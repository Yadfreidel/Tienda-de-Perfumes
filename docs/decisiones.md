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
