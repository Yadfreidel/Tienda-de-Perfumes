# Limen 7 Fragrances

Tienda en línea (detalle y mayoreo), pedidos por WhatsApp y panel de administración.
Más adelante: punto de venta (POS) e inventario por lotes.

**Stack:** Next.js 16 (App Router, Cache Components) · TypeScript estricto · Tailwind 4 + shadcn/ui ·
Supabase (Postgres, Auth, Storage, RLS, RPC, Realtime) · Zod · TanStack Query · Zustand ·
Vitest · Playwright.

## Requisitos

- Node.js 22 o superior
- Un proyecto de Supabase en la nube. No hace falta Docker: las pruebas de base de datos
  usan PGlite.

## Puesta en marcha

```bash
npm install
cp .env.example .env.local      # completa las llaves (ver comentarios del archivo)
npx supabase login              # pide un token personal de Supabase
npx supabase link --project-ref <ref-del-proyecto>
npx supabase db push --include-seed   # aplica migraciones + datos provisionales
npm run db:types                # genera los tipos desde la base real
npm run setup:dev               # usuarios de prueba por rol + logo (SOLO desarrollo)
npm run dev
```

Sin `.env.local` la app compila y abre, pero muestra datos vacíos.

## Scripts

| Script                                  | Qué hace                                                       |
| --------------------------------------- | -------------------------------------------------------------- |
| `npm run dev` / `build` / `start`       | Desarrollo / compilación / servidor de producción              |
| `npm run lint` · `typecheck` · `format` | Calidad de código                                              |
| `npm test`                              | Pruebas unitarias + base de datos (PGlite, sin red)            |
| `npm run test:integration`              | RLS contra Supabase real (necesita `.env.local`)               |
| `npm run e2e`                           | Playwright en 375 px y 1440 px (antes ejecuta `npm run build`) |
| `npm run db:types:local`                | Tipos generados desde las migraciones, sin conexión            |
| `npm run db:types`                      | Tipos generados desde el proyecto enlazado                     |
| `npm run db:push`                       | Aplica las migraciones pendientes al proyecto enlazado         |
| `npm run setup:dev`                     | Crea los usuarios de prueba y sube el logo                     |

## Estructura

```
src/app/(tienda)     Tienda pública: inicio, catálogo, producto, carrito, contacto, cuenta
src/app/(auth)       Ingresar, registro, recuperar contraseña
src/app/(panel)      Panel: resumen, pedidos, productos, catálogo, tienda, horario, tema, usuarios
src/app/api/pedidos  Única vía para crear pedidos (valida y llama a create_order)
src/features/*       Lógica por dominio (carrito, horario, pedidos, tema, usuarios…)
src/lib/*            Supabase, permisos, formatos (dinero, fechas, teléfono)
supabase/migrations  Esquema versionado; nunca cambies la base a mano
supabase/seed.sql    Datos provisionales (productos ficticios)
tests/db             RLS y funciones SQL sobre PGlite
tests/integration    RLS sobre Supabase real
tests/e2e            Playwright
docs/                Decisiones, tablas y respaldos
```

## Inventario (Fase 2)

En el panel, grupo **Inventario**:

- **Existencias**: frascos disponibles por lote, ajustes con motivo, conteo físico, mínimo para alertas.
- **Compras y contenedores**: suplidor, moneda, tasa, costos de importación; al recibir se crean los lotes con su
  costo real.
- **Suplidores**, **Historial de costos** (gráfica, alertas de aumento, precio sugerido) e **Importar inventario**
  (Excel/CSV, fotos en lote nombradas por SKU, reversible).
- **Lista de espera**: clientes que pidieron aviso de un producto agotado; se avisa por WhatsApp.

La tienda muestra "Agotado" y el filtro "Solo disponibles". Los costos solo los ve quien tiene `ver_costos`.

## Punto de venta (Fase 3)

En el panel, grupo **Ventas** (permiso `usar_pos`):

- **Punto de venta** (`/pos`): buscar por nombre, SKU o código de barras (un lector escribe el código y pulsa Enter),
  decants y ml sueltos, cliente, lista mayorista, descuentos con permiso, cobro mixto con vuelto o saldo a crédito.
  Atajos en la PC: **F2** buscar, **F9** cobrar. El ticket en curso se guarda en el dispositivo.
- **Caja**: apertura con fondo, resumen por método y cierre con efectivo contado; historial de cajas.
- **Facturas**: lista paginada, detalle con abonos, devoluciones parciales y anulación (permiso `anular_facturas`),
  ticket imprimible de 58/80 mm (`/ticket/<id>`) y PDF para WhatsApp.
- Los pedidos web tienen el botón **Facturar en el punto de venta**.

ITBIS, ancho de la impresora y mensaje del ticket: **Admin → Datos de la tienda → Facturación**.

## Mayoreo y crédito (Fase 4)

- **Tienda**: `/mayoreo` muestra el catálogo con la tabla de escalas a mayoristas aprobados (o a todos si se activa
  "precios mayoristas públicos"); a los demás les invita a solicitar cuenta. El precio por unidad baja con el total de
  unidades del pedido y hay un pedido mínimo (6 por defecto). `/cuenta` muestra el estado de cuenta.
- **Panel**, grupo **Clientes**: lista con filtros (mayoristas, con saldo), ficha con crédito, abonos y recordatorio por
  WhatsApp; **Solicitudes mayoristas** (aprobar con crédito o rechazar, y avisar por WhatsApp); **Cuentas por cobrar**
  por antigüedad, con exportación CSV. Permiso nuevo: `gestionar_clientes` (lo tiene el admin).

## Roles

| Rol           | Nivel | Puede                                         |
| ------------- | ----- | --------------------------------------------- |
| Cliente       | 10    | Comprar y ver sus pedidos                     |
| Mayorista     | 20    | Precios por volumen                           |
| Cajero        | 30    | Pedidos y POS (permisos finos configurables)  |
| Administrador | 40    | Catálogo, tienda, tema, usuarios hasta cajero |
| Propietario   | 50    | Todo, incluido crear o quitar administradores |

Además del rol, se pueden conceder permisos extra a cada usuario en **Admin → Usuarios**.

## Seguridad

- La llave secreta (`SUPABASE_SECRET_KEY`) solo se usa en el servidor
  ([src/lib/supabase/admin.ts](src/lib/supabase/admin.ts)) y nunca va al repositorio.
- Todas las tablas tienen RLS. Los precios de los pedidos los recalcula la base de datos.
- Hay un límite de pedidos por IP (con hash) y por teléfono.

Más detalle en [docs/decisiones.md](docs/decisiones.md).
