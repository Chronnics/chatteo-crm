import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";

/**
 * Cerrar o reabrir un chat desde la Bandeja.
 *
 * Al cerrar un chat:
 *  1. Marca `conversation.closed_at` y `closed_by_user_id`.
 *  2. Quita automáticamente la asignación del asesor en el lead (si tenía).
 *  3. Registra los logs internos en `conversation_event` (desasignación + cierre).
 */
export class CierreError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export type EstadoCierreDto = {
  closedAt: string | null;
  unassigned: boolean;
};

export async function cambiarEstadoCierre(
  organizationId: string,
  conversationId: string,
  closed: boolean,
  actorUserId: string | null
): Promise<EstadoCierreDto> {
  const db = getDb();

  const convRows = await db
    .select({
      id: schema.conversation.id,
      contactId: schema.conversation.contactId,
      closedAt: schema.conversation.closedAt,
    })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);

  const conv = convRows[0];
  if (!conv) {
    throw new CierreError(404, "not_found", "Conversación no encontrada");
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

  const now = new Date();
  let unassigned = false;

  await db.transaction(async (tx) => {
    if (closed) {
      await tx
        .update(schema.conversation)
        .set({
          closedAt: now,
          closedByUserId: actorUserId,
          updatedAt: now,
        })
        .where(
          scoped(
            schema.conversation.organizationId,
            organizationId,
            eq(schema.conversation.id, conversationId)
          )
        );

      // Al cerrar el chat, al lead se le quita automáticamente el asesor.
      const leadRows = await tx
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
            eq(schema.lead.contactId, conv.contactId)
          )
        )
        .limit(1);

      const lead = leadRows[0];
      if (lead?.assignedUserId) {
        unassigned = true;
        await tx
          .update(schema.lead)
          .set({ assignedUserId: null, updatedAt: now })
          .where(
            and(
              eq(schema.lead.organizationId, organizationId),
              eq(schema.lead.id, lead.id)
            )
          );
        await tx.insert(schema.conversationEvent).values({
          id: newId("conversationEvent"),
          organizationId,
          conversationId,
          type: "unassigned",
          actorUserId,
          targetUserId: lead.assignedUserId,
          actorName,
          targetName: lead.assignedUserName,
          // 1 ms antes para que en el hilo aparezca antes del cierre.
          createdAt: new Date(now.getTime() - 1),
        });
      }

      if (!conv.closedAt) {
        await tx.insert(schema.conversationEvent).values({
          id: newId("conversationEvent"),
          organizationId,
          conversationId,
          type: "closed",
          actorUserId,
          targetUserId: null,
          actorName,
          targetName: null,
          createdAt: now,
        });
      }
    } else {
      await tx
        .update(schema.conversation)
        .set({
          closedAt: null,
          closedByUserId: null,
          updatedAt: now,
        })
        .where(
          scoped(
            schema.conversation.organizationId,
            organizationId,
            eq(schema.conversation.id, conversationId)
          )
        );

      if (conv.closedAt) {
        await tx.insert(schema.conversationEvent).values({
          id: newId("conversationEvent"),
          organizationId,
          conversationId,
          type: "reopened",
          actorUserId,
          targetUserId: null,
          actorName,
          targetName: null,
          createdAt: now,
        });
      }
    }
  });

  return {
    closedAt: closed ? now.toISOString() : null,
    unassigned,
  };
}
