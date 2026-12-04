import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { PERMISOS_AGENTE } from "@/lib/auth/roles";
import {
  guardarPermisosDelAgente,
  permisosDelAgente,
} from "@/server/auth/agent-permissions";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  return Response.json({
    permissions: await permisosDelAgente(session.organizationId),
    catalogo: PERMISOS_AGENTE,
  });
});

const permissionsShape = Object.fromEntries(
  PERMISOS_AGENTE.map((p) => [p.clave, z.boolean().optional()])
);

const putSchema = z.object({
  permissions: z.object(permissionsShape).strict(),
});

/** El propietario decide qué puede hacer el rol Agente. */
export const PUT = withAuth(async (session, req: Request) => {
  if (session.role !== "owner") {
    return apiError(
      403,
      "forbidden",
      "Solo el propietario configura los permisos del Agente"
    );
  }
  const body = await parseBody(req, putSchema);
  if (!body.ok) return body.response;

  const permissions = await guardarPermisosDelAgente(
    session.organizationId,
    body.data.permissions
  );
  return Response.json({ ok: true, permissions });
});
