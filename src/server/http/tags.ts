import { apiError, parseBody } from "@/lib/api";
import { puede } from "@/lib/auth/roles";
import { conSesion } from "@/server/http/compartido";
import {
  crearEtiqueta,
  EtiquetaError,
  etiquetaSchema,
  listarEtiquetas,
} from "@/server/etiquetas";

/** Etiquetas del negocio: las usa todo el equipo; las crea quien configura. */
export const GET = conSesion(async (session) => {
  return Response.json({
    tags: await listarEtiquetas(session.organizationId),
    puedeEditar: puede(session, "gestionar_etiquetas"),
  });
});

export const POST = conSesion(async (session, req: Request) => {
  if (!puede(session, "gestionar_etiquetas")) {
    return apiError(403, "forbidden", "No tienes permiso para crear etiquetas. Pídelo al propietario en Ajustes → Equipo.");
  }
  const body = await parseBody(req, etiquetaSchema);
  if (!body.ok) return body.response;
  try {
    const tag = await crearEtiqueta(session.organizationId, body.data);
    return Response.json({ tag }, { status: 201 });
  } catch (err) {
    if (err instanceof EtiquetaError) {
      return apiError(err.status, err.code, err.message);
    }
    throw err;
  }
});
