# 080 — Etiquetas y vistas de trabajo de la Bandeja

**Feature Branch**: `080-etiquetas-y-vistas-bandeja`

**Created**: 2026-12-02

**Status**: Implementada. Documentación escrita después del código (spec de
documentación, no de diseño). Unitarias en verde:
`tests/unit/etiquetas.test.ts`, `tests/unit/vistas-bandeja.test.ts` y
`tests/unit/nav.test.ts`.

**Input**: pedido del negocio: separar los chats con etiquetas de color y
tener tres listas de trabajo —lo nuevo del día, lo asignado a mí y lo cerrado—
sin cambiar la forma en que se atiende el resto de la Bandeja.

**Carril**: ligero, con el modelo de datos dentro. Migración aditiva `0033`;
rutas internas de la UI; sin variables de entorno; sin cambios a la API v1, al
MCP ni al contrato del cerebro.

## Problema

La Bandeja ordena por el último mensaje, que sirve para conversar pero no para
repartir el trabajo: al empezar el día no hay dónde ver quién escribió por
primera vez hoy, quién tiene ya un responsable y qué prospectos se cerraron.
Y no hay forma de marcar un chat como «mayoreo», «cotización» o «urgente» sin
meter esa información en las notas o en el nombre del contacto.

## Historias

### H1 — Etiquetas con color, administradas en Ajustes

- **CA-1.1** Ajustes → Etiquetas lista las etiquetas del negocio con su
  nombre y color; quien administra puede crear, editar y borrar. El resto del
  equipo las ve en modo lectura.
- **CA-1.2** El nombre se recorta y colapsa espacios, dura de 1 a 32
  caracteres y no distingue mayúsculas para el duplicado: «VIP» y «vip» son la
  misma etiqueta. Se conserva cómo la escribió su dueño.
- **CA-1.3** El color es `#rrggbb` opaco. La pantalla ofrece una paleta de
  partida y un selector libre; la vista previa usa la misma tinta que la
  Bandeja.
- **CA-1.4** La tinta (blanca o el negro de WhatsApp) se elige por contraste
  real, no por un umbral fijo de luminosidad: un amarillo claro pide tinta
  oscura y un verde profundo, blanca.
- **CA-1.5** Hasta 30 etiquetas por negocio. Borrar una la quita de todas las
  conversaciones (cascada de la llave foránea).

### H2 — Etiquetar una conversación y filtrar por etiqueta

- **CA-2.1** En los detalles de la conversación, «Etiquetas» muestra las
  aplicadas y permite editarlas; cada toque guarda el conjunto completo. Hasta
  12 por chat.
- **CA-2.2** La fila de la Bandeja pinta hasta dos etiquetas y resume el resto
  en «+N», con el nombre completo en el tooltip.
- **CA-2.3** El botón «Filtrar» gana «Etiqueta» con las etiquetas presentes en
  la bandeja, en orden alfabético. El filtro se combina con etapa, canal,
  «Por vencer» y anuncios, y se puede quitar desde los filtros puestos.

### H3 — Tres vistas de trabajo

- **CA-3.1** «Fila»: conversaciones cuyo **primer mensaje entrante** cayó hoy
  en la zona horaria del negocio. Se ordenan por llegada: primero quien lleva
  más tiempo esperando su primera respuesta. La fecha no sale de
  `created_at` (un hilo puede nacer de un saliente) ni de `last_inbound_at`
  (avanza con cada mensaje).
- **CA-3.2** «Asignadas a mí»: el prospecto tiene responsable y es la persona
  que está mirando. Sin asignar no es «de todos».
- **CA-3.3** «Cerradas»: la etapa del prospecto ya salió del embudo abierto
  (`kind` `won` o `lost`). La fila conserva su chip de etapa para que se lea
  si se ganó o se perdió.
- **CA-3.4** Las tres pestañas muestran su contador y respetan los filtros ya
  puestos (canal, búsqueda, etapa, etiqueta, vencimiento, anuncios). «Esperando»
  mantiene su orden propio; las demás suben primero los chats fijados.
- **CA-3.5** En el celular las pestañas se acomodan en varias líneas sin
  cortar ninguna; el panel de detalles se sigue abriendo con «Mostrar
  detalles».

### H4 — Asignar el prospecto a una persona del equipo

- **CA-4.1** El panel de la conversación tiene «Asignada a» con las personas
  de la organización y «Sin asignar». Al elegir, se guarda y la lista se
  refresca; la fila muestra el nombre con un distintivo.
- **CA-4.2** La asignación vive en el prospecto (`lead.assigned_user_id`), no
  en la conversación: es la misma persona en todos los canales y el Pipeline
  la lee del mismo sitio.
- **CA-4.3** Solo se puede asignar a alguien que pertenezca al equipo del
  negocio. Un contacto sin prospecto lo recibe en la primera etapa abierta al
  asignarlo; si no hay etapas abiertas, se explica y no se toca nada.
- **CA-4.4** Cualquiera del equipo puede tomar o repartir un chat; crear,
  editar y borrar etiquetas queda para quien configura (propietario o
  administrador).

### H5 — Aislamiento y tiempo real

- **CA-5.1** Toda lectura y escritura pasa por `scoped()` con la organización
  de la sesión; una etiqueta o una persona de otro negocio responde 422 y una
  conversación ajena, 404.
- **CA-5.2** Etiquetar o asignar publica `conversation.updated`; la Bandeja
  vuelve a pedir la lista y el panel se sincroniza sin recargar la página.
- **CA-5.3** El buscador de chats sigue mirando solo nombre y teléfono; las
  etiquetas no lo ensucian.

## Modelo de datos (`0033_etiquetas_y_asignacion`)

- `tag`: `id`, `organization_id`, `name`, `color`, `created_at`,
  `updated_at`. Único por `(organization_id, lower(name))`; índice por
  `(organization_id, name)`.
- `conversation_tag`: puente `id`, `organization_id`, `conversation_id`,
  `tag_id`, `created_at`; único por `(conversation_id, tag_id)`, índices por
  organización con etiqueta y con conversación; las tres llaves foráneas
  borran en cascada.
- `lead.assigned_user_id`: texto opcional que referencia `user.id` con
  `ON DELETE set null`; índice `(organization_id, assigned_user_id)`.

## Superficies

- `GET /api/tags` → `{ tags, puedeEditar }`.
- `POST /api/tags`, `PATCH|DELETE /api/tags/[id]` (configurar).
- `PUT /api/conversations/[id]/tags` → `{ tagIds }` reemplaza el conjunto.
- `PUT /api/conversations/[id]/assignee` → `{ userId: string | null }`.
- `GET /api/settings/team` añade `userId` para el selector.
- `ConversationDto` añade `leadId`, `stageKind`, `assignedUserId`,
  `assignedUserName`, `firstInboundAt`, `nuevoHoy` y `tags`.

## Decisiones

- **D1 — La etiqueta es de la conversación, no del contacto.** El mismo
  cliente puede escribir por WhatsApp y por Instagram con intenciones
  distintas; además, clasificar es una decisión operativa del hilo, no un dato
  permanente de la persona.
- **D2 — El responsable vive en el prospecto.** Duplicarlo en la conversación
  obligaría a mantener dos verdades y el Pipeline mostraría otra. La
  conversación lo resuelve por su contacto.
- **D3 — «Fila» se calcula en SQL y en la zona del negocio.** Una subconsulta
  correlacionada pide el primer `direction = 'in'` por conversación sobre
  `message_org_conv_idx` (con `organization_id` primero); «hoy» empieza a las
  00:00 de la zona configurada, aunque el servidor corra en UTC.
- **D4 — Cerrado es un `kind`, no un nombre de etapa.** Así el negocio puede
  renombrar «Cliente» o «Perdido» sin romper la vista; el chip sigue diciendo
  cómo se llama hoy.
- **D5 — La tinta se calcula, no se guarda.** Se guarda solo el color; el
  contraste se deriva con la luminancia relativa en `src/lib/etiquetas.ts`, y
  la misma función la usan Ajustes, la fila y el panel.
- **D6 — Un solo evento para etiquetas y asignación.** `conversation.updated`
  ya existe y la Bandeja hace un refetch completo; no hace falta un evento
  nuevo ni un parche optimista permanente.
- **D7 — Sin API v1 ni MCP en esta entrega.** Son rutas internas de la UI. Si
  se publican, será una spec aparte con su contrato, permisos y pruebas.

## Fuera de alcance

- Etiquetas sobre contactos, reglas automáticas o etiquetado masivo.
- Reparto automático de prospectos por turnos, carga o horario.
- Reportes de etiquetas en Resultados.
- Exponer etiquetas o asignación en la API v1, el MCP o `/api/bot/*`.
