import { conSesion } from "@/server/http/compartido";
import { apiError, parseBody } from "@/lib/api";
import { puede } from "@/lib/auth/roles";
import {
  borrarRespuesta,
  editarRespuesta,
  QuickReplyError,
  respuestaSchema,
} from "@/server/quick-replies";


type Params = { params: Promise<{ id: string }> };

/** 049 — Editar una respuesta rápida: solo quien configura. */
export const PATCH = conSesion(async (session, req: Request, ctx: Params) => {
  if (!puede(session, "gestionar_respuestas_rapidas")) {
    return apiError(403, "forbidden", "No tienes permiso para editar respuestas rápidas. Pídelo al propietario en Ajustes → Equipo.");
  }
  const { id } = await ctx.params;
  const body = await parseBody(req, respuestaSchema);
  if (!body.ok) return body.response;
  try {
    return Response.json({ respuesta: await editarRespuesta(session.organizationId, id, body.data) });
  } catch (err) {
    if (err instanceof QuickReplyError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});

/** Borrar: solo quien configura. */
export const DELETE = conSesion(async (session, _req: Request, ctx: Params) => {
  if (!puede(session, "gestionar_respuestas_rapidas")) {
    return apiError(403, "forbidden", "No tienes permiso para borrar respuestas rápidas. Pídelo al propietario en Ajustes → Equipo.");
  }
  const { id } = await ctx.params;
  try {
    await borrarRespuesta(session.organizationId, id);
    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof QuickReplyError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});
