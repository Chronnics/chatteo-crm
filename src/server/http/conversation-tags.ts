import { apiError, parseBody } from "@/lib/api";
import { publish } from "@/server/events/bus";
import {
  definirEtiquetasDeConversacion,
  EtiquetaError,
  etiquetasDeChatSchema,
} from "@/server/etiquetas";
import { conSesion } from "@/server/http/compartido";

type Params = { params: Promise<{ id: string }> };

/**
 * Reemplaza las etiquetas de una conversación. Cualquiera del equipo puede
 * etiquetar: es una decisión operativa, no de configuración.
 */
export const PUT = conSesion(async (session, req: Request, ctx: Params) => {
  const body = await parseBody(req, etiquetasDeChatSchema);
  if (!body.ok) return body.response;
  const { id } = await ctx.params;
  try {
    const tags = await definirEtiquetasDeConversacion(
      session.organizationId,
      id,
      body.data.tagIds
    );
    publish(session.organizationId, {
      type: "conversation.updated",
      data: { conversation: { id } },
    });
    return Response.json({ tags });
  } catch (err) {
    if (err instanceof EtiquetaError) {
      return apiError(err.status, err.code, err.message);
    }
    throw err;
  }
});
