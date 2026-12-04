# Auditoría · Limen 7 Fragrances

Fecha: 4 de diciembre de 2026. Commit auditado: `6529638`. Actualizada tras el **bloque 1** (ver §0).
Base de datos revisada: proyecto Supabase `esxqnmxqcbvjozmkhkpr` (22 migraciones aplicadas a mano con el editor SQL,
más los datos de ejemplo).

## 0. Bloques de trabajo

### Bloque 1 (4 dic 2026) · listo

Decisiones tuyas: la base `esxqnmxqcbvjozmkhkpr` es **producción** (no se crean usuarios ni facturas de prueba en
ella), los productos ficticios **se conservan**, y el diseño debe **seguir el tema del panel**.

| Cambio                                                                                      | Archivos                                                            | Verificación                                                                                       |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| El diseño de inicio y catálogo usa solo los colores, botones y tipografía del tema          | `storefront.module.css`                                             | Prueba `storefront-css.test.ts` (falla con el CSS anterior); capturas con 3 temas en 375 y 1440 px |
| 4 columnas en PC; menú del encabezado en una línea desde 1024 px                            | `storefront.module.css`                                             | Capturas a 1024, 1152, 1280 y 1440 px, sin desbordes                                               |
| "Mayoreo" visible en el celular (atajos del inicio y pie de página)                         | `(tienda)/page.tsx`, `store-footer.tsx`                             | Captura 375 px                                                                                     |
| POS: saldo, vencido y crédito disponible del cliente; no deja facturar si excede el crédito | `pos/customer-credit.tsx`, `ticket-panel.tsx`, `payment-dialog.tsx` | Tipos y lint; la base además lo bloquea (prueba "límite de crédito y vencimiento")                 |
| 4 pruebas e2e corregidas                                                                    | `tests/e2e/tienda.spec.ts`, `checkout.tsx`                          | Playwright 17/17                                                                                   |

Nota: los títulos ahora usan la tipografía elegida en **Admin → Marca y colores** (hoy Cinzel). El diseño de Codex
usaba Cormorant Garamond: si la prefieres, elígela ahí.

## 1. Resumen ejecutivo

El código de las Fases 1 a 4 está construido y probado: 224 pruebas automáticas pasan, la base cumple las reglas de
seguridad (RLS en las 39 tablas, costos ocultos al cajero, nada se borra) y el sitio se ve bien en celular y PC.
**Lo que impide usarlo en producción hoy no es el código, es la configuración.**

| Fase                 | Avance aprox. | Comentario                                                                                |
| -------------------- | ------------- | ----------------------------------------------------------------------------------------- |
| 1 · Base y tienda    | 95 %          | Falta MFA para administradores                                                            |
| 2 · Inventario       | 85 %          | Faltan etiquetas imprimibles de código de barras/QR y "baja rotación"                     |
| 3 · Facturación      | 95 %          | Concurrencia probada solo en la base de prueba, no en Supabase real                       |
| 4 · Mayoreo          | 95 %          | Probado en base de prueba; en la base real no se crean usuarios de prueba (es producción) |
| 5 · Reportes y admin | 25 %          | Hay historial de costos, alertas y auditoría; faltan la sección Reportes y exportar       |
| 6 · Crecimiento      | 5 %           | Solo la lista de espera básica                                                            |

**Los 5 problemas más graves**

1. **Llave secreta expuesta y aún activa.** Se pegó en el chat y sigue funcionando (verificado: responde 200). Quien
   la tenga puede leer y cambiar todo, incluidos costos y facturas.
2. **Vercel no está conectado a la base.** El sitio publicado no muestra productos (verificado con `curl` al
   catálogo): faltan las variables de entorno o volver a publicar. Hoy no se pueden recibir pedidos en línea.
3. **No hay ningún propietario.** La tabla `user_roles` está vacía: nadie puede entrar al panel.
4. **Datos de ejemplo en la base.** Hay 10 perfumes, suplidores y contenedores ficticios, y el WhatsApp de la tienda es
   el número provisional `18090000000`: los pedidos irían a un número falso. Los movimientos de inventario no se
   pueden borrar (por diseño), solo desactivar.
5. ~~**El rediseño ignora el editor de colores.**~~ **Resuelto en el bloque 1**: inicio y catálogo ahora toman todos los
   colores del tema; una prueba impide volver a poner colores fijos.

## 2. Tabla de cumplimiento

Estados: **Completo** (comprobado ejecutando o con prueba que pasa), **Parcial**, **Falta**, **Con errores**,
**No verificado**.

### 3 · Roles y permisos

| Sección | Requisito                                                                                       | Estado   | Evidencia                                                                                                           | Qué falta o qué está mal                      |
| ------- | ----------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 3       | Cinco roles con niveles                                                                         | Completo | Migración 003; prueba `rls.test.ts` "propietario: nivel 50"                                                         | —                                             |
| 3       | Permisos finos en tablas (`dar_descuentos`, `ver_costos`, `anular_facturas`, `editar_precios`…) | Completo | Migraciones 003, 020, 022 (`gestionar_clientes`); pruebas "descuentos: el cajero sin permiso no puede"              | —                                             |
| 3       | Solo el propietario crea administradores (en la base)                                           | Completo | Pruebas "el admin puede crear cajeros pero NO administradores", "el cliente no puede darse rol de admin"            | No probado en Supabase real (no hay usuarios) |
| 3       | Auditoría de anulaciones, precios, ajustes y permisos                                           | Completo | 18 triggers `audit_*` (consulta a `information_schema.triggers`); pruebas "cambiar un precio queda en la auditoría" | —                                             |

### 4 · Tienda pública

| Sección | Requisito                                                                             | Estado   | Evidencia                                                                                                                | Qué falta o qué está mal                                                              |
| ------- | ------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| 4.1     | Tarjetas con foto, marca, ml, notas, precio y "Agregar"                               | Completo | Capturas 375/1440 px de `/catalogo`                                                                                      | —                                                                                     |
| 4.1     | Filtros: categoría, marca, precio, disponibilidad                                     | Completo | `catalog-filters.tsx`                                                                                                    | —                                                                                     |
| 4.1     | Buscador con sugerencias; ordenar por precio, novedad, más vendido                    | Completo | `search-box.tsx`; búsqueda "cedro" probada contra Supabase real                                                          | —                                                                                     |
| 4.1     | "Agotado" automático y "Avísame cuando llegue"                                        | Completo | "Cedro Real" sale Agotado en la base real; prueba "lista de espera"                                                      | La prueba de Playwright es frágil (ver §3)                                            |
| 4.2     | Escalas por cantidad en `price_tiers`                                                 | Completo | Migración 008; prueba "12 o más unidades bajan a la siguiente escala"                                                    | —                                                                                     |
| 4.2     | Visible solo a mayoristas aprobados; ajuste para hacerlo público                      | Completo | Política `price_tiers_read`; prueba "anon no ve precios por volumen" (también en Supabase real)                          | —                                                                                     |
| 4.2     | Mínimo de pedido mayorista configurable                                               | Completo | `wholesale_min_qty`; prueba "por debajo del mínimo se rechaza"                                                           | —                                                                                     |
| 4.2     | Precio por unidad según el total del carrito                                          | Completo | `src/lib/pricing.ts`, `mayoreo/cart.test.ts`                                                                             | —                                                                                     |
| 4.2     | Solicitud de mayorista y aprobación en el panel                                       | Completo | `/mayoreo/solicitud`, `/clientes/solicitudes`; prueba "aprobar: rol mayorista…"                                          | Enlace a "Mayoreo" agregado en el inicio y el pie de página (bloque 1)                |
| 4.3     | Decants que descuentan ml del frasco madre                                            | Completo | Prueba "decant descuenta ml del frasco madre"                                                                            | —                                                                                     |
| 4.4     | Carrito persistente con datos de entrega                                              | Completo | Zustand persistido; prueba e2e "carrito vacío"                                                                           | —                                                                                     |
| 4.5     | Pedido guardado con número `L7-000245` y WhatsApp con el formato pedido               | Completo | Prueba "ejemplo del pedido: 2 × 2,500 + 1 × 1,800 = 6,800"; "números únicos y consecutivos"                              | En producción no funciona hasta conectar Vercel; el número de WhatsApp es provisional |
| 4.6     | Horario por turnos, feriados, interruptor manual                                      | Completo | `save_business_hours`; pruebas de `getStoreStatus`                                                                       | —                                                                                     |
| 4.6     | Cerrado: escala de grises, botón bloqueado, cuenta regresiva en hora de Santo Domingo | Completo | Captura real a las 8:52 a. m. ("Abrimos en 7 min 21 s", gris); prueba "lee la hora local aunque el servidor esté en UTC" | —                                                                                     |
| 4.6     | Pedidos programados (opcional)                                                        | Completo | `allow_scheduled_orders`                                                                                                 | —                                                                                     |

### 5 · Punto de venta y facturación

| Sección | Requisito                                                       | Estado   | Evidencia                                                                                                  | Qué falta o qué está mal                                                                                     |
| ------- | --------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 5       | Venta rápida por nombre o código de barras, detalle o mayorista | Completo | `/pos`, `pos_search`; prueba "en el POS la escala también usa el total del ticket"                         | —                                                                                                            |
| 5       | Decants por frasco o por ml                                     | Completo | Prueba "decant… ml sueltos también"                                                                        | —                                                                                                            |
| 5       | Pedidos entrantes en vivo; un clic los convierte en factura     | Completo | Realtime en `panel-queries.ts` y publicación en migración 010; prueba "Pedidos web convertidos en factura" | Realtime no verificado en Supabase real                                                                      |
| 5       | Pagos efectivo, transferencia, tarjeta, crédito y mixtos        | Completo | Pruebas "Pagos, crédito y descuentos"                                                                      | —                                                                                                            |
| 5       | Descuentos con permiso y registro de quién                      | Completo | Prueba "el cajero sin permiso no puede; el administrador sí y queda registrado"                            | —                                                                                                            |
| 5       | Ticket 58/80 mm y PDF para WhatsApp                             | Completo | `/ticket/[id]`, `/api/facturas/[id]/pdf`; `ticket-pdf.test.ts`                                             | —                                                                                                            |
| 5       | Numeración `F-000001` sin saltos ante ventas simultáneas        | Parcial  | Prueba "F-000001/F-000002 sin salto tras un fallo"; prueba de concurrencia real en `tests/integration`     | La prueba de 10 ventas simultáneas contra Supabase **no se ha corrido** (escribe datos; necesita tu permiso) |
| 5       | Anulación y devolución al lote correcto                         | Completo | Pruebas "anular devuelve el stock al lote original", "devolución parcial: nota D-000001"                   | —                                                                                                            |
| 5       | Cierre de caja con esperado contra contado                      | Completo | Prueba "cierre: efectivo esperado = fondo + cobros…"                                                       | —                                                                                                            |
| 5       | Campos RNC, tipo de comprobante, ITBIS preparados               | Completo | Migración 020 (`customer_rnc`, `fiscal_type`, `ncf`); prueba ITBIS 274.58                                  | —                                                                                                            |

### 6 · Inventario

| Sección | Requisito                                                           | Estado   | Evidencia                                                                                 | Qué falta o qué está mal                         |
| ------- | ------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 6       | Suplidores, contenedores, gastos, lotes, movimientos                | Completo | Migración 016; `/inventario/compras`, `/inventario/suplidores`                            | —                                                |
| 6       | Costo real = precio suplidor + gastos / unidades, con tasa guardada | Completo | Prueba "Recibir compra (costo real)" y "previewPurchase (misma fórmula…)"                 | —                                                |
| 6       | PEPS por lote; línea guarda lote y costo; dos lotes = dos registros | Completo | Prueba "PEPS da RD$ 8,000"; "una línea que cruza dos lotes guarda dos consumos"           | —                                                |
| 6       | Promedio ponderado como segunda lectura                             | Completo | Vista `variant_costs`; prueba "el administrador ve… promedio ponderado"                   | —                                                |
| 6       | Una función transaccional de salida y otra de devolución            | Completo | `private.consume_stock`, `private.restore_stock` (migración 017)                          | —                                                |
| 6       | `stock_movements` solo de inserción                                 | Completo | Trigger `stock_movements_append_only`; prueba "los movimientos no se editan ni se borran" | —                                                |
| 6       | Gráfica de costo por compra y variación %                           | Completo | `cost-chart.tsx`, vista `lot_costs`                                                       | —                                                |
| 6       | Alerta de subida de costo con precio sugerido                       | Completo | `cost_alert_pct`, `inventario/math.ts` + pruebas                                          | —                                                |
| 6       | Comparar el mismo perfume entre suplidores                          | Completo | `cost-history.tsx`                                                                        | —                                                |
| 6       | Margen por producto, lote, suplidor, categoría y periodo            | Parcial  | Margen por lote (`lot_costs`) y por factura (`invoice_margins`)                           | Falta por categoría, suplidor y periodo (Fase 5) |
| 6       | Valor del inventario al costo y al precio                           | Completo | Vista `variant_costs`                                                                     | —                                                |
| 6       | Stock mínimo con alerta                                             | Completo | `stock-table.tsx`                                                                         | —                                                |
| 6       | Productos de baja rotación                                          | Falta    | No existe                                                                                 | Fase 5                                           |
| 6       | Gastos operativos (opcional)                                        | Falta    | No existe                                                                                 | Fase 5                                           |
| 6       | Conteo físico y ajustes con motivo obligatorio                      | Completo | `adjust_stock`, `set_stock_count`; pruebas "Ajustes y conteo"                             | —                                                |
| 6       | Ubicación del producto                                              | Completo | Campo `location` en lotes                                                                 | —                                                |
| 6       | Código de barras/QR con etiquetas imprimibles                       | Parcial  | Campo `barcode` en variantes                                                              | Faltan las etiquetas imprimibles                 |
| 6       | `branch_id` en inventario, lotes, ventas y caja                     | Completo | Consulta a columnas: lo tienen todas las tablas operativas                                | `waitlist` no lo tiene (menor)                   |

### 7 · Administración

| Sección | Requisito                                                                                | Estado   | Evidencia                                                                                                                       | Qué falta o qué está mal                        |
| ------- | ---------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 7.1     | Crear, desactivar y eliminar usuarios; rol y permisos finos                              | Completo | `/admin/usuarios`, `usuarios/actions.ts`                                                                                        | —                                               |
| 7.1     | Historial de actividad por usuario                                                       | Completo | `users-admin.tsx` lee `audit_log`                                                                                               | —                                               |
| 7.1     | MFA para administradores (recomendado)                                                   | Falta    | No existe                                                                                                                       | —                                               |
| 7.2     | Logo claro/oscuro, favicon, portada                                                      | Completo | `theme-editor.tsx`, `logo_dark_url`                                                                                             | —                                               |
| 7.2     | Paleta editable, temas prediseñados, degradados, vista previa, contraste                 | Completo | `theme.ts`, pruebas `theme.test.ts` ("detecta y corrige texto ilegible")                                                        | —                                               |
| 7.2     | Colores aplicados en **toda** la app al instante                                         | Completo | `storefront.module.css` usa solo variables del tema; prueba `storefront-css.test.ts`; capturas con Negro y Plata, Dorado y Rosa | Bloque 1                                        |
| 7.3     | Datos del negocio, mapa, redes, horario, envíos, pagos, cuentas, políticas               | Completo | `/admin/tienda`, `/admin/horario`                                                                                               | Los valores actuales son provisionales del seed |
| 7.4     | Aviso superior                                                                           | Completo | `announcement`                                                                                                                  | —                                               |
| 7.4     | Destacados y "Lo más vendido"                                                            | Completo | `getFeaturedProducts`, `getBestSellers`                                                                                         | —                                               |
| 7.4     | Banners, colecciones ("Regalos"), cupones con fechas                                     | Falta    | No existen                                                                                                                      | Cupones: Fase 6; banners/colecciones: Fase 5    |
| 7.5     | Reportes de ventas, más vendidos/rentables, ganancia por producto/lote/suplidor/vendedor | Falta    | No hay sección `/reportes`                                                                                                      | Fase 5                                          |
| 7.5     | Cuentas por cobrar                                                                       | Completo | `/clientes/cuentas-por-cobrar`, prueba "antigüedad de saldos"                                                                   | —                                               |
| 7.5     | Cuentas por pagar (suplidores)                                                           | Falta    | No existe                                                                                                                       | Fase 5                                          |
| 7.5     | Exportar a Excel y PDF                                                                   | Parcial  | CSV de cuentas por cobrar; PDF de tickets                                                                                       | Falta en reportes (Fase 5)                      |
| 7.6     | Guías y "Reportar un problema"                                                           | Falta    | No existen                                                                                                                      | Fase 5                                          |

### 8 · Base de datos y seguridad

| Sección | Requisito                                                              | Estado   | Evidencia                                                                                                                                                                                    | Qué falta o qué está mal                                                                                 |
| ------- | ---------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 8       | Todas las tablas pedidas                                               | Completo | 39 tablas en `public`                                                                                                                                                                        | —                                                                                                        |
| 8       | Dinero en `numeric`, nunca `float`                                     | Completo | Consulta: 0 columnas `real`/`double precision`                                                                                                                                               | —                                                                                                        |
| 8       | Fechas en UTC con zona                                                 | Completo | Consulta: 0 columnas `timestamp` sin zona; pruebas de fechas                                                                                                                                 | —                                                                                                        |
| 8       | Nada se borra (productos, facturas, movimientos)                       | Completo | 17 triggers `*_no_delete` / `append_only`                                                                                                                                                    | —                                                                                                        |
| 8       | Vistas de reportes (stock, valor, margen)                              | Completo | `inventory_levels`, `variant_costs`, `lot_costs`, `invoice_margins`, `customer_receivables`                                                                                                  | —                                                                                                        |
| 8       | Índices y paginación                                                   | Completo | Índices en migraciones; listas con `range()`                                                                                                                                                 | —                                                                                                        |
| 8       | Secuencias para pedidos y facturas                                     | Completo | `order_number_seq` y `document_counters` bloqueado por fila                                                                                                                                  | —                                                                                                        |
| 8       | Seed con productos, dos suplidores, dos contenedores, usuarios por rol | Completo | `seed.sql` + `npm run setup:dev`                                                                                                                                                             | Los usuarios de prueba no se crearon en Supabase real                                                    |
| 8       | RLS en todas las tablas                                                | Completo | Consulta `relrowsecurity`: 0 tablas sin RLS                                                                                                                                                  | —                                                                                                        |
| 8       | Costos nunca llegan a clientes ni cajeros                              | Completo | Vistas filtran con `ver_costos`; pruebas "el cajero ve existencias pero NO costos", "el cajero no lee consumos por lote ni márgenes"; en Supabase real el anónimo recibe 401 en `stock_lots` | Falta repetirlo en Supabase real con un cajero                                                           |
| 8       | Storage: bucket público y privado                                      | Completo | Migración 012                                                                                                                                                                                | —                                                                                                        |
| 8       | Anti-spam en formularios públicos                                      | Completo | Límite 5 pedidos/10 min por IP; trampa para bots; 3 solicitudes mayoristas por día                                                                                                           | —                                                                                                        |
| 8       | Pruebas de RLS por rol                                                 | Completo | `tests/db/rls.test.ts` (base de prueba)                                                                                                                                                      | En Supabase real solo se probó el visitante (5 pruebas); las de cada rol se omiten por falta de usuarios |

### 9 · Asistente de importación

| Sección | Requisito                                                                | Estado   | Evidencia                                                              | Qué falta o qué está mal |
| ------- | ------------------------------------------------------------------------ | -------- | ---------------------------------------------------------------------- | ------------------------ |
| 9       | Plantilla, subir, vista previa, validar, importar como lotes de apertura | Completo | `/inventario/importar`; pruebas "Importación" y "validación de filas"  | —                        |
| 9       | Deshacer toda la importación                                             | Completo | `revert_import`; prueba "deshacer saca el stock y desactiva lo creado" | —                        |
| 9       | Fotos en bloque por código                                               | Completo | `bulk-photos.tsx`                                                      | —                        |

### 10 · Diseño responsive y experiencia

| Sección | Requisito                                                                  | Estado        | Evidencia                                           | Qué falta o qué está mal |
| ------- | -------------------------------------------------------------------------- | ------------- | --------------------------------------------------- | ------------------------ |
| 10      | Celular: 2 columnas, carrito desde abajo, WhatsApp flotante, menú inferior | Completo      | Capturas 375 px; `cart-sheet.tsx` (`side="bottom"`) | —                        |
| 10      | Tablet 3 columnas, carrito lateral                                         | Completo      | CSS del rediseño y `cart-sheet.tsx`                 | —                        |
| 10      | PC 4 columnas, filtros laterales fijos                                     | Completo      | Capturas 1024 y 1440 px                             | Bloque 1                 |
| 10      | Panel: menú inferior en celular, lateral en PC, atajos en el POS           | Completo      | `panel-nav.tsx`; F2/F9 en el POS                    | —                        |
| 10      | Áreas táctiles de 44 px                                                    | Completo      | Prueba e2e "objetivos táctiles de al menos 44 px"   | —                        |
| 10      | Imágenes WebP con carga diferida                                           | Completo      | `next/image`; portada en `.webp`                    | —                        |
| 10      | PWA instalable con caché básico                                            | Completo      | `manifest.ts`, `public/sw.js`, `offline.html`       | —                        |
| 10      | Sin desbordes en 375 y 1440 px                                             | Completo      | 14 capturas de Playwright, desborde 0 y 0 errores   | —                        |
| 10      | Probar en Chrome, Safari y Edge                                            | No verificado | Playwright solo usa Chromium                        | —                        |

### 11 · Estructura y operación

| Sección | Requisito                                | Estado   | Evidencia                          | Qué falta o qué está mal |
| ------- | ---------------------------------------- | -------- | ---------------------------------- | ------------------------ |
| 11      | Carpetas por funcionalidad               | Completo | `src/features/*`, `src/app/(tienda | panel                    | auth)` | El mayoreo vive en `(tienda)/mayoreo` en vez de un grupo `(mayorista)`: mismo resultado |
| 11      | GitHub Actions con lint, tipos y pruebas | Completo | `.github/workflows/ci.yml`         | —                        |
| 11      | Respaldos documentados                   | Completo | `docs/respaldos.md`                | —                        |
| 11      | Tres ambientes con su propio Supabase    | Falta    | Solo existe un proyecto            | Ver pregunta 1           |
| 11      | Sentry (opcional)                        | Falta    | —                                  | Opcional                 |

## 3. Resultados de ejecución (4 dic 2026)

| Verificación                  | Comando                               | Resultado                                                                                                        |
| ----------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Lint                          | `npm run lint`                        | Sin errores ni advertencias                                                                                      |
| Tipos                         | `npx tsc --noEmit`                    | Sin errores                                                                                                      |
| Formato                       | `npx prettier --check .`              | Sin observaciones (bloque 1)                                                                                     |
| Pruebas                       | `npx vitest run`                      | **226 pasan**, 6 omitidas (bloque 1)                                                                             |
| Integración con Supabase real | `npm run test:integration`            | **5 pasan** (visitante anónimo); 6 omitidas (faltan usuarios por rol y permiso para escribir)                    |
| Build                         | `npm run build`                       | Compila sin errores                                                                                              |
| Playwright (375 y 1440 px)    | `npx playwright test`                 | **17 pasan**, 1 omitida (solo móvil). Los 4 fallos iniciales eran de las pruebas y se corrigieron en el bloque 1 |
| Capturas                      | Playwright en 7 páginas × 2 tamaños   | 0 desbordes horizontales, 0 errores de JavaScript                                                                |
| Migraciones en limpio         | Las 22 sobre base de prueba (PGlite)  | Aplican sin error (también los archivos para el editor SQL)                                                      |
| Base real                     | REST con llave pública                | 22 migraciones y seed presentes; anónimo bloqueado en `stock_lots`, `invoices`, `wholesale_applications` (401)   |
| Sitio en Vercel               | `curl` a `/`, `/catalogo`, `/mayoreo` | Responden 200, pero el catálogo sale **vacío** (sin conexión a Supabase)                                         |

## 4. Hallazgos de seguridad (de más a menos grave)

| #   | Gravedad | Hallazgo                                                                                    | Qué significa para el negocio                                                                                        | Cómo se verificó                                                                                                                                           |
| --- | -------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Crítica  | La llave secreta de Supabase se compartió en el chat y sigue activa                         | Quien la vea puede leer costos, borrar o cambiar datos saltándose toda la seguridad                                  | Petición con esa llave a `stock_lots`: responde 200                                                                                                        |
| 2   | Alta     | No hay propietario en la base                                                               | Nadie puede administrar; el primero que obtenga acceso de base decide                                                | `user_roles` vacía                                                                                                                                         |
| 3   | Media    | Un solo proyecto de Supabase para pruebas y producción                                      | Las pruebas que escriben (facturas, usuarios de prueba) dejarían datos permanentes en la tienda real                 | Solo existe `esxqnmxqcbvjozmkhkpr`                                                                                                                         |
| 4   | Media    | Datos ficticios y WhatsApp provisional en la base real                                      | Clientes podrían ver productos falsos; los pedidos irían a un número inexistente                                     | `store_settings.whatsapp_number = 18090000000`                                                                                                             |
| 5   | Baja     | MFA no activado para administradores                                                        | Una contraseña robada de un admin basta para entrar                                                                  | No hay código de MFA                                                                                                                                       |
| 6   | Media    | Un cliente nuevo creado desde el POS queda con crédito **sin tope** (`credit_limit` vacío)  | Un cajero podría vender fiado sin límite a cualquier cliente nuevo; solo el administrador puede ponerle tope después | Migraciones 010 y 022: el valor por defecto es vacío = sin tope. **Pregunta pendiente**                                                                    |
| —   | Cumple   | La llave `service_role` no está en el repositorio ni en el navegador                        | —                                                                                                                    | `git grep` y `git log -p` sin coincidencias; el único `sb_secret_` en el bundle es código de la librería que revisa prefijos; `admin.ts` usa `server-only` |
| —   | Cumple   | RLS en todas las tablas                                                                     | —                                                                                                                    | 0 de 39 tablas sin RLS                                                                                                                                     |
| —   | Cumple   | Costos y precios mayoristas ocultos a quien no tiene permiso                                | —                                                                                                                    | Pruebas por rol en base de prueba; visitante en Supabase real                                                                                              |
| —   | Cumple   | Solo el propietario cambia administradores (en la base)                                     | —                                                                                                                    | Pruebas de `rls.test.ts`                                                                                                                                   |
| —   | Cumple   | Dinero `numeric`, fechas con zona, borrado lógico, movimientos solo de inserción, auditoría | —                                                                                                                    | Consultas al catálogo de Postgres y pruebas                                                                                                                |
| —   | Cumple   | Salida de stock transaccional PEPS con bloqueo y numeración segura                          | —                                                                                                                    | Pruebas de PEPS y numeración; concurrencia real pendiente                                                                                                  |

## 5. Deuda técnica y riesgos

- **Rediseño con estilos propios** (`storefront.module.css`): colores fijos, reglas que dependen de `data-testid` y de
  clases de Tailwind (`.grid:has(...)`, `.aspect-square`). Un cambio pequeño en los componentes puede romper el diseño
  sin que ninguna prueba lo detecte.
- ~~**Pruebas e2e frágiles**~~: corregidas en el bloque 1.
- **Migraciones aplicadas a mano** en el editor SQL: funcionan y quedaron registradas en
  `supabase_migrations.schema_migrations`, pero las siguientes conviene aplicarlas con la CLI (`supabase login`).
- **Tipos de la base** generados desde las migraciones, no desde la base real (`npm run db:types` necesita la CLI).
- **`waitlist` sin `branch_id`**: menor, para cuando haya segunda sucursal.
- **Solo Chromium** en Playwright; Safari y Edge sin probar.

## 6. Plan de trabajo propuesto

### Prioridad 1 · Seguridad y lo que impide operar

| Tarea                                                                            | Quién               | Esfuerzo          | Archivos                                                           |
| -------------------------------------------------------------------------------- | ------------------- | ----------------- | ------------------------------------------------------------------ |
| Cambiar la llave secreta en Supabase y ponerla en `.env.local`                   | Tú                  | Pequeño           | —                                                                  |
| Poner las 5 variables en Vercel y volver a publicar                              | Tú                  | Pequeño           | —                                                                  |
| Crear tu cuenta y hacerte propietario                                            | Tú                  | Pequeño           | `supabase/editor-sql/6-hacerme-propietario.sql`                    |
| Decidir qué hacer con los datos ficticios (pregunta 2)                           | Tú y yo             | Pequeño o mediano | Migración nueva para desactivarlos, si eliges eso                  |
| Corregir las 4 pruebas e2e frágiles                                              | Yo                  | Pequeño           | `tests/e2e/tienda.spec.ts`, `checkout.tsx` (agregar `data-testid`) |
| Verificar en Supabase real: roles, costos ocultos al cajero y ventas simultáneas | Yo (con tu permiso) | Mediano           | `npm run setup:dev`, `tests/integration/*`                         |

### Prioridad 2 · Lo que falta de la Fase 4 y criterios de aceptación

| Tarea                                                 | Esfuerzo | Archivos                                      |
| ----------------------------------------------------- | -------- | --------------------------------------------- |
| Que el rediseño use los colores del tema (pregunta 3) | Mediano  | `storefront.module.css`                       |
| 4 columnas en PC (pregunta 4)                         | Pequeño  | `storefront.module.css`                       |
| Enlace a "Mayoreo" en el celular                      | Pequeño  | `bottom-nav.tsx` o `store-footer.tsx`         |
| Crédito disponible del cliente en el POS              | Pequeño  | `pos/customer-dialog.tsx`, `ticket-panel.tsx` |
| `branch_id` en `waitlist`                             | Pequeño  | Migración nueva 023                           |

### Prioridad 3 · Fase 5 (reportes y administración avanzada)

| Tarea                                                                                     | Esfuerzo | Archivos                                                         |
| ----------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------- |
| Sección `/reportes`: ventas por día, semana y mes; detalle y mayor                        | Grande   | Migración de vistas, `src/features/reportes/*`                   |
| Más vendidos y más rentables; ganancia por producto, lote, suplidor, vendedor y categoría | Grande   | Vistas SQL nuevas con `ver_costos`                               |
| Exportar reportes a Excel y PDF                                                           | Mediano  | `exceljs` (dependencia nueva, te lo explicaré antes) y `pdf-lib` |
| Productos de baja rotación                                                                | Pequeño  | Vista SQL                                                        |
| Cuentas por pagar a suplidores                                                            | Mediano  | Migración (pagos a compras) y pantalla                           |
| Gastos operativos (opcional)                                                              | Mediano  | Migración y pantalla                                             |
| Etiquetas imprimibles de código de barras/QR                                              | Mediano  | `inventario/etiquetas`                                           |
| Visor general de auditoría                                                                | Pequeño  | Pantalla sobre `audit_log`                                       |
| MFA para administradores                                                                  | Mediano  | Supabase Auth MFA                                                |
| Banners y colecciones                                                                     | Mediano  | Migración y editor                                               |
| Guías y "Reportar un problema"                                                            | Mediano  | Migración, bucket privado, pantalla                              |

### Prioridad 4 · Fase 6 (crecimiento)

Notificaciones, cupones con fechas, lealtad, lista de espera avanzada, WhatsApp Business API y facturación
electrónica (e-CF). Cada una se estima al llegar.
