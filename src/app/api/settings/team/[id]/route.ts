import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { ROLES_EQUIPO } from "@/lib/auth/roles";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  role: z.enum(ROLES_EQUIPO),
});

/** Cambiar el rol de un miembro (owner only). El propietario no se toca. */
export const PATCH = withAuth(async (session, req: Request, ctx: Params) => {
  if (session.role !== "owner") {
    return apiError(403, "forbidden", "Solo el propietario cambia los roles");
  }
  const body = await parseBody(req, patchSchema);
  if (!body.ok) return body.response;

  const { id } = await ctx.params;
  const db = getDb();
  const [target] = await db
    .select({ id: schema.member.id, role: schema.member.role })
    .from(schema.member)
    .where(
      scoped(
        schema.member.organizationId,
        session.organizationId,
        eq(schema.member.id, id)
      )
    )
    .limit(1);
  if (!target) return apiError(404, "not_found", "Miembro no encontrado");
  if (target.role === "owner") {
    return apiError(
      403,
      "forbidden",
      "El propietario conserva su rol; cambia el de otro miembro"
    );
  }

  await db
    .update(schema.member)
    .set({ role: body.data.role })
    .where(
      scoped(
        schema.member.organizationId,
        session.organizationId,
        eq(schema.member.id, id)
      )
    );
  return Response.json({ ok: true, role: body.data.role });
});
