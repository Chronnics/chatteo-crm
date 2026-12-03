import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { publish } from "@/server/events/bus";
import {
  asignarConversacion,
  AsignacionError,
} from "@/server/inbox/asignacion";
import { conSesion } from "@/server/http/compartido";

type Params = { params: Promise<{ id: string }> };

const asignarSchema = z.object({
  /** `null` explícito la quita; el campo siempre viene. */
  userId: z.string().min(1).nullable(),
});

/** Cualquiera del equipo puede tomar o repartir un chat. */
export const PUT = conSesion(async (session, req: Request, ctx: Params) => {
  const body = await parseBody(req, asignarSchema);
  if (!body.ok) return body.response;
  const { id } = await ctx.params;
  try {
    const assignee = await asignarConversacion(
      session.organizationId,
      id,
      body.data.userId,
      session.userId
    );
    publish(session.organizationId, {
      type: "conversation.updated",
      data: { conversation: { id } },
    });
    return Response.json({ assignee });
  } catch (err) {
    if (err instanceof AsignacionError) {
      return apiError(err.status, err.code, err.message);
    }
    throw err;
  }
});
