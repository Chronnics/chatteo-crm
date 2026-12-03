import { apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { conSesion } from "@/server/http/compartido";
import {
  borrarEtiqueta,
  editarEtiqueta,
  EtiquetaError,
  etiquetaSchema,
} from "@/server/etiquetas";

type Params = { params: Promise<{ id: string }> };

export const PATCH = conSesion(async (session, req: Request, ctx: Params) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo quien administra edita etiquetas");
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
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo quien administra borra etiquetas");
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
