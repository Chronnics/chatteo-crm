import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/**
 * 081 — El nombre de quien escribe desde el CRM, para firmar el saliente.
 *
 * Se guarda como copia en `message.sent_by_name`: el cliente nunca ve la
 * firma y el hilo conserva quién lo escribió aunque después cambie de nombre
 * o deje el equipo. Si la persona ya no existe, el mensaje sale sin firma.
 */
export async function nombreDeUsuario(
  userId: string | null | undefined
): Promise<string | null> {
  if (!userId) return null;
  const rows = await getDb()
    .select({ name: schema.user.name })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  return rows[0]?.name ?? null;
}
