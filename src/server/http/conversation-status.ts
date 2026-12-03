import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { publish } from "@/server/events/bus";
import {
  cambiarEstadoCierre,
  CierreError,
} from "@/server/inbox/cierre";
import { conSesion } from "@/server/http/compartido";

type Params = { params: Promise<{ id: string }> };

const estadoSchema = z.object({
  closed: z.boolean(),
});

/** Cualquiera del equipo puede cerrar o reabrir una conversación. */
export const PUT = conSesion(async (session, req: Request, ctx: Params) => {
  const body = await parseBody(req, estadoSchema);
  if (!body.ok) return body.response;
  const { id } = await ctx.params;
  try {
    const estado = await cambiarEstadoCierre(
      session.organizationId,
      id,
      body.data.closed,
      session.userId
    );
    publish(session.organizationId, {
      type: "conversation.updated",
      data: { conversation: { id } },
    });
    return Response.json(estado);
  } catch (err) {
    if (err instanceof CierreError) {
      return apiError(err.status, err.code, err.message);
    }
    throw err;
  }
});
