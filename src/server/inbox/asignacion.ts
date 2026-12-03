import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { createLeadForContact } from "@/server/inbox/lead-activity";

/**
 * Asignar una conversación a alguien del equipo.
 *
 * La asignación vive en el LEAD, no en la conversación: es la misma persona en
 * todos los canales y el Pipeline también la lee. `null` la quita. Cada cambio
 * queda anotado en `conversation_event` como log interno del chat.
 */
export class AsignacionError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export type AsignadoDto = {
  userId: string;
  name: string;
} | null;

export async function asignarConversacion(
  organizationId: string,
  conversationId: string,
  userId: string | null,
  actorUserId: string | null = null
): Promise<AsignadoDto> {
  const db = getDb();

  const conv = await db
    .select({ contactId: schema.conversation.contactId })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  if (!conv[0]) {
    throw new AsignacionError(404, "not_found", "Conversación no encontrada");
  }

  let asignado: AsignadoDto = null;
  if (userId) {
    const miembro = await db
      .select({ name: schema.user.name })
      .from(schema.member)
      .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
      .where(
        scoped(
          schema.member.organizationId,
          organizationId,
          eq(schema.member.userId, userId)
        )
      )
      .limit(1);
    if (!miembro[0]) {
      throw new AsignacionError(
        422,
        "persona_desconocida",
        "Esa persona no pertenece al equipo de este negocio"
      );
    }
    asignado = { userId, name: miembro[0].name };
  }

  let actorName: string | null = null;
  if (actorUserId) {
    const actor = await db
      .select({ name: schema.user.name })
      .from(schema.user)
      .where(eq(schema.user.id, actorUserId))
      .limit(1);
    actorName = actor[0]?.name ?? null;
  }

  let lead = await db
    .select({
      id: schema.lead.id,
      assignedUserId: schema.lead.assignedUserId,
      assignedUserName: schema.user.name,
    })
    .from(schema.lead)
    .leftJoin(schema.user, eq(schema.lead.assignedUserId, schema.user.id))
    .where(
      scoped(
        schema.lead.organizationId,
        organizationId,
        eq(schema.lead.contactId, conv[0].contactId)
      )
    )
    .limit(1);

  // Un contacto importado puede no tener lead todavía. Asignarlo no debe
  // fallar por eso: se crea en la primera etapa abierta, como la ingesta.
  if (!lead[0]) {
    const creado = await createLeadForContact({
      organizationId,
      contactId: conv[0].contactId,
      at: new Date(),
      source: "dueno",
    });
    if (!creado) {
      throw new AsignacionError(
        409,
        "sin_etapas",
        "El tablero no tiene etapas abiertas donde colocar al prospecto"
      );
    }
    lead = [{ id: creado.id, assignedUserId: null, assignedUserName: null }];
  }

  const prevUserId = lead[0]!.assignedUserId;
  const prevUserName = lead[0]!.assignedUserName;
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(schema.lead)
      .set({ assignedUserId: userId, updatedAt: now })
      .where(
        and(
          eq(schema.lead.organizationId, organizationId),
          eq(schema.lead.id, lead[0]!.id)
        )
      );

    if (prevUserId !== userId) {
      if (userId) {
        await tx.insert(schema.conversationEvent).values({
          id: newId("conversationEvent"),
          organizationId,
          conversationId,
          type: "assigned",
          actorUserId,
          targetUserId: userId,
          actorName,
          targetName: asignado?.name ?? null,
          createdAt: now,
        });
      } else {
        await tx.insert(schema.conversationEvent).values({
          id: newId("conversationEvent"),
          organizationId,
          conversationId,
          type: "unassigned",
          actorUserId,
          targetUserId: prevUserId,
          actorName,
          targetName: prevUserName,
          createdAt: now,
        });
      }
    }
  });

  return asignado;
}
