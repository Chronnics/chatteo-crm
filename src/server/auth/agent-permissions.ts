import { eq } from "drizzle-orm";
import {
  normalizarPermisosAgente,
  type PermisosAgente,
} from "@/lib/auth/roles";
import { getDb, schema } from "@/lib/db";

/** Los permisos vigentes del rol Agente en una organización. */
export async function permisosDelAgente(
  organizationId: string
): Promise<PermisosAgente> {
  const [row] = await getDb()
    .select({ agentPermissions: schema.organization.agentPermissions })
    .from(schema.organization)
    .where(eq(schema.organization.id, organizationId))
    .limit(1);
  return normalizarPermisosAgente(row?.agentPermissions);
}

/**
 * Guarda el conjunto COMPLETO de permisos del Agente. Lo que no venga en el
 * objeto queda apagado, que es el valor seguro por defecto.
 */
export async function guardarPermisosDelAgente(
  organizationId: string,
  value: unknown
): Promise<PermisosAgente> {
  const permissions = normalizarPermisosAgente(value);
  await getDb()
    .update(schema.organization)
    .set({ agentPermissions: permissions })
    .where(eq(schema.organization.id, organizationId));
  return permissions;
}
