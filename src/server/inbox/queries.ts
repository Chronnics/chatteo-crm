import { and, desc, eq, gt, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { isWindowOpen, replyWindow, windowRemainingMs } from "@/server/inbox/window";
import { capabilitiesFor, windowMsFor } from "@/server/channels/capabilities";
import type { ConversationDto } from "@/lib/types";
import type { EtiquetaDto } from "@/lib/etiquetas";
import { businessTimezone } from "@/server/analytics/period";
import { todayInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { etiquetasPorConversacion } from "@/server/etiquetas";
import { finDePausa, type DuracionPausa } from "@/server/inbox/reactivacion";
import { aFecha, esperaConVentana, esperaDesdeSql } from "@/server/inbox/esperando";
import type { EsperaDto } from "@/lib/esperando";

/**
 * 018 — El anuncio de origen viaja con la conversación. La llave única
 * (organización, conversación) garantiza a lo más una fila por renglón, así
 * que el LEFT JOIN no multiplica la lista.
 */
const anuncioDeLaConversacion = and(
  eq(schema.adAttribution.organizationId, schema.conversation.organizationId),
  eq(schema.adAttribution.conversationId, schema.conversation.id)
);

const anuncioDeLista = {
  id: schema.adAttribution.id,
  headline: schema.adAttribution.headline,
  sourceId: schema.adAttribution.sourceId,
  sourceType: schema.adAttribution.sourceType,
};

function aAnuncioDeLista(
  fila: {
    id: string | null;
    headline: string | null;
    sourceId: string | null;
    sourceType: string | null;
  } | null
): ConversationDto["anuncio"] {
  // Sin fila, drizzle devuelve el objeto con todo en null (o null a secas).
  if (!fila?.id) return null;
  return {
    headline: fila.headline,
    sourceId: fila.sourceId,
    sourceType: fila.sourceType,
  };
}

export async function listConversations(
  organizationId: string,
  since?: Date,
  /** 077 — La hora con la que se decide quién espera a una persona. */
  ahora: Date = new Date()
): Promise<ConversationDto[]> {
  const db = getDb();
  // 064 — `organization_id` primero: es la primera columna de
  // `message_org_conv_idx`. Sin ella Postgres recorre TODOS los mensajes por
  // cada conversación de la lista (segundos con unas decenas de miles).
  const previewSql = sql<string | null>`(
    select coalesce(m.text, m.type)
    from message m
    where m.organization_id = ${schema.conversation.organizationId}
      and m.conversation_id = ${schema.conversation.id}
    order by m.created_at desc
    limit 1
  )`;
  // La «Fila» son los chats donde el cliente escribió por primera vez HOY.
  // El primer entrante no se puede deducir de `last_inbound_at` (que avanza
  // con cada mensaje) ni de `conversation.created_at` (puede nacer de un
  // saliente): se pregunta a los mensajes.
  const firstInboundSql = sql<string | null>`(
    select m.created_at
    from message m
    where m.organization_id = ${schema.conversation.organizationId}
      and m.conversation_id = ${schema.conversation.id}
      and m.direction = 'in'
    order by m.created_at asc
    limit 1
  )`;

  // La zona del negocio decide dónde empieza «hoy»; la lista no debe cambiar
  // de criterio solo porque el servidor corra en UTC.
  const [tz, etiquetas] = await Promise.all([
    businessTimezone(organizationId),
    etiquetasPorConversacion(organizationId),
  ]);
  const inicioHoy = zonedWallClockToUtc(todayInTz(ahora, tz), "00:00", tz);

  const rows = await db
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
      preview: previewSql,
      stageName: schema.pipelineStage.name,
      stageKind: schema.pipelineStage.kind,
      leadId: schema.lead.id,
      assignedUserId: schema.lead.assignedUserId,
      assignedUserName: schema.user.name,
      firstInboundAt: firstInboundSql,
      anuncio: anuncioDeLista,
      // 077: desde cuándo espera a una persona. Las subconsultas solo corren
      // para las que pueden estar esperando: las demás cortan en el `case`.
      esperaDesde: esperaDesdeSql({ ahora }),
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .leftJoin(
      schema.lead,
      and(
        eq(schema.lead.contactId, schema.contact.id),
        eq(schema.lead.organizationId, schema.conversation.organizationId)
      )
    )
    .leftJoin(
      schema.pipelineStage,
      eq(schema.pipelineStage.id, schema.lead.stageId)
    )
    .leftJoin(schema.user, eq(schema.user.id, schema.lead.assignedUserId))
    .leftJoin(schema.adAttribution, anuncioDeLaConversacion)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.isTest, false),
        since ? gt(schema.conversation.updatedAt, since) : undefined
      )
    )
    .orderBy(desc(sql`coalesce(${schema.conversation.lastMessageAt}, ${schema.conversation.createdAt})`));

  return rows.map((r) => {
    const firstInbound = aFecha(r.firstInboundAt);
    return serializeConversation(
      r.conversation,
      r.contact,
      r.preview,
      r.stageName,
      aAnuncioDeLista(r.anuncio),
      esperaConVentana(r.conversation, aFecha(r.esperaDesde), { ahora }),
      {
        leadId: r.leadId,
        stageKind: r.stageKind,
        assignedUserId: r.assignedUserId,
        assignedUserName: r.assignedUserName,
        firstInboundAt: firstInbound?.toISOString() ?? null,
        nuevoHoy: Boolean(
          firstInbound && inicioHoy && firstInbound >= inicioHoy
        ),
        tags: etiquetas.get(r.conversation.id) ?? [],
      }
    );
  });
}

export async function getConversation(
  organizationId: string,
  conversationId: string
) {
  const db = getDb();
  const rows = await db
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
      anuncio: anuncioDeLista,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .leftJoin(schema.adAttribution, anuncioDeLaConversacion)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  const row = rows[0];
  return row ? { ...row, anuncio: aAnuncioDeLista(row.anuncio) } : null;
}

export async function listMessages(
  organizationId: string,
  conversationId: string,
  since?: Date
) {
  const db = getDb();
  return db
    .select({ message: schema.message, media: schema.mediaAsset })
    .from(schema.message)
    .leftJoin(
      schema.mediaAsset,
      eq(schema.message.mediaAssetId, schema.mediaAsset.id)
    )
    .where(
      scoped(
        schema.message.organizationId,
        organizationId,
        eq(schema.message.conversationId, conversationId),
        since ? gt(schema.message.createdAt, since) : undefined
      )
    )
    .orderBy(schema.message.createdAt);
}

export type ConversationExtra = {
  leadId?: string | null;
  stageKind?: "open" | "won" | "lost" | null;
  assignedUserId?: string | null;
  assignedUserName?: string | null;
  firstInboundAt?: string | null;
  nuevoHoy?: boolean;
  tags?: EtiquetaDto[];
};

export function serializeConversation(
  c: typeof schema.conversation.$inferSelect,
  contact: typeof schema.contact.$inferSelect,
  preview: string | null = null,
  stageName: string | null = null,
  anuncio: ConversationDto["anuncio"] = null,
  /**
   * 077 — Solo la lista lo calcula (`listConversations`). Quien serializa una
   * sola conversación (el PATCH) lo deja en null: la Bandeja relee la lista
   * con el evento que publica.
   */
  espera: EsperaDto | null = null,
  extra: ConversationExtra = {}
): ConversationDto {
  const caps = capabilitiesFor(c.channel);
  // 024: la extensión humana solo existe en los canales que la declaran.
  const reply =
    caps.humanAgentWindowMs !== null
      ? replyWindow(c.channel, c.lastInboundAt)
      : null;
  return {
    id: c.id,
    channel: c.channel,
    contact: { id: contact.id, name: contact.name, phone: contact.phone },
    stageName,
    stageKind: extra.stageKind ?? null,
    leadId: extra.leadId ?? null,
    assignedUserId: extra.assignedUserId ?? null,
    assignedUserName: extra.assignedUserName ?? null,
    firstInboundAt: extra.firstInboundAt ?? null,
    nuevoHoy: extra.nuevoHoy ?? false,
    tags: extra.tags ?? [],
    closedAt: c.closedAt?.toISOString() ?? null,
    aiEnabled: c.aiEnabled,
    handoffAt: c.handoffAt?.toISOString() ?? null,
    aiPausedUntil: c.aiPausedUntil?.toISOString() ?? null,
    handoffReason: c.handoffReason,
    lastInboundAt: c.lastInboundAt?.toISOString() ?? null,
    lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
    unreadCount: c.unreadCount,
    // 022: la ventana es la del canal (48 h en TikTok, 24 en los demás).
    windowOpen: isWindowOpen(c.lastInboundAt, new Date(), windowMsFor(c.channel)),
    windowRemainingMs: windowRemainingMs(
      c.lastInboundAt,
      new Date(),
      windowMsFor(c.channel)
    ),
    humanWindow: reply
      ? { open: reply.humanAgentTag, remainingMs: reply.humanAgentTag ? reply.operatorRemainingMs : 0 }
      : null,
    composer: {
      media: caps.outboundMedia,
      structured: caps.structuredMessages,
      // 039: la UI solo ofrece «Responder» donde el canal cita.
      quoteReply: caps.quoteReplies,
    },
    preview,
    espera,
    anuncio,
  };
}

export async function updateConversation(
  organizationId: string,
  conversationId: string,
  patch: {
    aiEnabled?: boolean;
    reactivate?: boolean;
    markRead?: boolean;
    /** 076 — Cuánto dura la pausa al apagar la IA. Sin él, indefinida. */
    pauseFor?: DuracionPausa;
  }
) {
  const db = getDb();
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.aiEnabled !== undefined) {
    set.aiEnabled = patch.aiEnabled;
    // «Hasta mañana» es en la zona del negocio: la de su agenda.
    set.aiPausedUntil = patch.aiEnabled
      ? null
      : patch.pauseFor && patch.pauseFor !== "indefinida"
        ? finDePausa(patch.pauseFor, await businessTimezone(organizationId))
        : null;
  }
  if (patch.reactivate) {
    set.handoffAt = null;
    set.handoffReason = null;
    set.aiEnabled = patch.aiEnabled ?? true;
    set.aiPausedUntil = null;
  }
  if (patch.markRead) set.unreadCount = 0;

  const updated = await db
    .update(schema.conversation)
    .set(set)
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, conversationId)
      )
    )
    .returning();
  return updated[0] ?? null;
}
