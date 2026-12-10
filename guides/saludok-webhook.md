# Webhook de SaludOK

Aplicá [la migración de la cola](../migrations/20261206_saludok_webhook_outbox.sql) en Supabase después de la migración de consultas. Las altas posteriores a esa migración quedan en cola incluso si todavía no configuraste un receptor. Las consultas anteriores no generan eventos retroactivos.

En n8n, creá un nodo **Webhook** con método **POST** y autenticación **Header Auth**. Configurá el nombre del encabezado como `Authorization` y su valor como `Bearer <token>`. Publicá el flujo y copiá su **Production URL**.

Configurá estas variables en `server/.env` para desarrollo o en el entorno del servicio de API para Docker o Dokploy. Reiniciá la API para cargar los cambios.

```dotenv
SALUDOK_WEBHOOK_URL=https://n8n.example.com/webhook/saludok
SALUDOK_WEBHOOK_TOKEN=token-compartido-con-n8n
```

El servidor acepta HTTP solo en loopback para pruebas. En cada entrega incluye el encabezado `Idempotency-Key` con el mismo UUID que `lead_id` en el cuerpo.

```json
{
  "event": "lead.created",
  "lead_id": "ac1d1e9a-97f7-4b86-8809-2abfd098d473",
  "seller_id": "1b1095f3-57b5-4ad3-ab85-ffca395dc04d",
  "created_at": "2026-12-06T15:00:00+00:00",
  "source": "public_link",
  "contact": {
    "name": "Contacto de prueba",
    "phone": "+5491199990110"
  },
  "possible_duplicate": false
}
```

El origen es `public_link` para el formulario público o `whatsapp` para la carga manual. `possible_duplicate` refleja el resultado de la validación al dar de alta la consulta.

Configurá el flujo para guardar o encolar durablemente el lead con una restricción única sobre `lead_id`. Si ya existe, devolvé un resultado exitoso sin volver a crearlo. Devolvé HTTP 2xx solo después de esa operación. Podés usar el modo **Using Respond to Webhook Node** y emitir la respuesta desde ese nodo. [Documentación del nodo Webhook de n8n](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/#respond) Los errores de red, tiempos de espera y respuestas diferentes de 2xx dejan el envío pendiente. La API reintenta con espera creciente hasta un máximo de una hora entre intentos. Un fallo posterior a la recepción puede provocar un reenvío con el mismo identificador y cuerpo.
## Informar un cambio de estado desde n8n

Aplicá `migrations/20261206_saludok_status_sync.sql` después de la migración de consultas. Configurá `SALUDOK_STATUS_WEBHOOK_TOKEN` en el entorno de la API con un secreto propio para esta ruta y reiniciá el servicio.

Desde un nodo HTTP Request de n8n, enviá un POST a `/api/saludok/webhooks/status` en la URL base de la API de Roost. Usá una credencial con el encabezado `Authorization: Bearer <secreto>` y enviá JSON.

```json
{
  "lead_id": "ac1d1e9a-97f7-4b86-8809-2abfd098d473",
  "status": "quoted",
  "changed_at": "2026-12-06T15:10:00Z"
}
```

Mapeá los estados comerciales a `new`, `contacted`, `quoted`, `needs_validation` o `not_closed`. Usá la fecha del cambio en el sistema comercial, con zona horaria. Conservá esa fecha en los reintentos.

La API responde `200` con `result: updated` si aplicó el aviso o `result: ignored` si ya existe una actualización con fecha igual o posterior. Devuelve `404` para un `lead_id` desconocido y `409` si el referido requiere revisión de un duplicado. Podés reenviar el aviso tras la revisión. Si el cambio reabre un referido y ya hay otro vendedor con una consulta abierta para ese teléfono, Roost lo marca para revisión.
