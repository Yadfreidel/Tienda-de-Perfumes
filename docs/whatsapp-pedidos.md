# Avisos de pedido y pago por WhatsApp

El checkout conserva el enlace manual al WhatsApp del negocio. Los avisos automáticos usan el número guardado en el pedido y requieren consentimiento en ese pedido. El proyecto tiene un negocio por instalación. Configura el ID del número de WhatsApp Business de ese negocio y un token de servidor con acceso a ese número.

## Activación

1. Aplica la migración de pagos y WhatsApp antes de desplegar la aplicación.
2. Configura las variables de WhatsApp de .env.example en el servidor. Usa la versión Graph soportada por tu app de Meta.
3. Aprueba ambas plantillas como **Utility** en el idioma de WHATSAPP_TEMPLATE_LANGUAGE. Usa parámetros posicionales y registra el webhook HTTPS /api/whatsapp para el campo messages. El token de verificación y el App Secret son distintos.
4. Programa un GET periódico a /api/whatsapp/pendientes con Authorization: Bearer <CRON_SECRET>. Cada alta, confirmación y reintento intenta procesar la cola inmediatamente. El trabajo periódico recupera avisos todavía pendientes si se interrumpe la ejecución.
5. Prueba primero con números de prueba autorizados en Meta.

## Plantillas para aprobación

**limen_pedido_recibido** · sin encabezado multimedia

```text
Pedido recibido | {{1}}
Hola, {{2}}. Recibimos tu pedido {{3}}.
Productos: {{4}}
Entrega: {{5}}
Total: {{6}}
Pago: {{7}}
{{8}} Gracias por elegirnos.
```

Ejemplos en orden: LIMEN 7 FRAGRANCES, Laura, L7-000024, Oud Imperial · 100 ml × 1, Retiro en tienda, RD$ 3,800.00, Pendiente de verificación, Te avisaremos por este medio cuando confirmemos el pago.

**limen_pago_confirmado** · encabezado **Documento**, adjunta un PDF de ejemplo sin datos reales al solicitar la aprobación

```text
Pago confirmado | {{1}}
Hola, {{2}}. Confirmamos el pago de tu pedido {{3}}.
Productos: {{4}}
Importe pagado: {{5}}
{{6}} Gracias por elegirnos.
```

Ejemplos en orden: LIMEN 7 FRAGRANCES, Laura, L7-000024, Oud Imperial · 100 ml × 1, RD$ 3,800.00, Te avisaremos cuando esté listo para retirar.

## Operación

- La confirmación requiere gestionar_pedidos y usar_pos. Para pedidos sin factura verifica transferencias o cobros externos con tarjeta y genera un recibo. El efectivo pasa por caja en POS. Si una factura tiene saldo, se reutiliza el cobro de POS, con una caja abierta. La facturación posterior aplica el importe prepagado sin volver a pedirlo.
- El PDF se sube como documento privado por ID de media, nunca mediante un enlace público. Se conserva el mismo PDF en los reintentos de un pago. El enlace del panel exige una sesión con permisos.
- Enviado indica aceptación de Cloud API. Entregado requiere un webhook autenticado de entrega o lectura. Si se pierde la confirmación del proveedor, el panel muestra confirmación pendiente y espera el webhook. Solo los avisos con un fallo confirmado admiten reintento.
