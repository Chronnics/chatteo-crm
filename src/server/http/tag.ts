import { apiError, parseBody } from "@/lib/api";
import { puede } from "@/lib/auth/roles";
import { conSesion } from "@/server/http/compartido";
import {
  borrarEtiqueta,
  editarEtiqueta,
  EtiquetaError,
  etiquetaSchema,
} from "@/server/etiquetas";

type Params = { params: Promise<{ id: string }> };

export const PATCH = conSesion(async (session, req: Request, ctx: Params) => {
  if (!puede(session, "gestionar_etiquetas")) {
    return apiError(403, "forbidden", "No tienes permiso para editar etiquetas. Pídelo al propietario en Ajustes → Equipo.");
  }
  const body = await parseBody(req, etiquetaSchema);
  if (!body.ok) return body.response;
  const { id } = await ctx.params;
  try {
    const tag = await editarEtiqueta(session.organizationId, id, body.data);
    return Response.json({ tag });
  } catch (err) {
    if (err instanceof EtiquetaError) {
      return apiError(err.status, err.code, err.message);
    }
    throw err;
  }
});

export const DELETE = conSesion(async (session, _req: Request, ctx: Params) => {
  if (!puede(session, "gestionar_etiquetas")) {
    return apiError(403, "forbidden", "No tienes permiso para borrar etiquetas. Pídelo al propietario en Ajustes → Equipo.");
  }
  const { id } = await ctx.params;
  try {
    await borrarEtiqueta(session.organizationId, id);
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof EtiquetaError) {
      return apiError(err.status, err.code, err.message);
    }
    throw err;
  }
});
