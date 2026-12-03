import { and, asc, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import {
  NOMBRE_ETIQUETA_MAX,
  normalizarColor,
  normalizarNombreEtiqueta,
  TOPE_ETIQUETAS,
  TOPE_ETIQUETAS_POR_CHAT,
  type EtiquetaDto,
} from "@/lib/etiquetas";

/**
 * Etiquetas de la organización. Las rutas solo comprueban sesión y permiso;
 * aquí vive la validación y la escritura, para poder probarla sin navegador.
 */

export class EtiquetaError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export const etiquetaSchema = z.object({
  name: z
    .string()
    .transform(normalizarNombreEtiqueta)
    .refine((n) => n.length > 0 && n.length <= NOMBRE_ETIQUETA_MAX, {
      message: `el nombre lleva de 1 a ${NOMBRE_ETIQUETA_MAX} caracteres`,
    }),
  color: z
    .string()
    .transform((c) => normalizarColor(c))
    .refine((c): c is string => c !== null, {
      message: "el color debe ser hexadecimal opaco, por ejemplo #25d366",
    }),
});

export const etiquetasDeChatSchema = z.object({
  tagIds: z.array(z.string().min(1)).max(TOPE_ETIQUETAS_POR_CHAT),
});

function aDto(fila: typeof schema.tag.$inferSelect): EtiquetaDto {
  return { id: fila.id, name: fila.name, color: fila.color };
}

function esDuplicado(err: unknown): boolean {
  const code =
    (err as { code?: string })?.code ??
    (err as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

const duplicada = (nombre: string) =>
  new EtiquetaError(409, "duplicada", `Ya existe una etiqueta «${nombre}»`);

export async function listarEtiquetas(
  organizationId: string
): Promise<EtiquetaDto[]> {
  const filas = await getDb()
    .select()
    .from(schema.tag)
    .where(scoped(schema.tag.organizationId, organizationId))
    .orderBy(asc(schema.tag.name));
  return filas.map(aDto);
}

export async function crearEtiqueta(
  organizationId: string,
  datos: z.infer<typeof etiquetaSchema>
): Promise<EtiquetaDto> {
  const db = getDb();
  const [{ n } = { n: 0 }] = await db
    .select({ n: count() })
    .from(schema.tag)
    .where(scoped(schema.tag.organizationId, organizationId));
  if (Number(n) >= TOPE_ETIQUETAS) {
    throw new EtiquetaError(
      409,
      "tope",
      `Caben hasta ${TOPE_ETIQUETAS} etiquetas`
    );
  }
  try {
    const [fila] = await db
      .insert(schema.tag)
      .values({ id: newId("tag"), organizationId, ...datos })
      .returning();
    return aDto(fila!);
  } catch (err) {
    if (esDuplicado(err)) throw duplicada(datos.name);
    throw err;
  }
}

export async function editarEtiqueta(
  organizationId: string,
  id: string,
  datos: z.infer<typeof etiquetaSchema>
): Promise<EtiquetaDto> {
  try {
    const [fila] = await getDb()
      .update(schema.tag)
      .set({ ...datos, updatedAt: new Date() })
      .where(scoped(schema.tag.organizationId, organizationId, eq(schema.tag.id, id)))
      .returning();
    if (!fila) throw new EtiquetaError(404, "not_found", "Etiqueta no encontrada");
    return aDto(fila);
  } catch (err) {
    if (esDuplicado(err)) throw duplicada(datos.name);
    throw err;
  }
}

export async function borrarEtiqueta(
  organizationId: string,
  id: string
): Promise<void> {
  const filas = await getDb()
    .delete(schema.tag)
    .where(scoped(schema.tag.organizationId, organizationId, eq(schema.tag.id, id)))
    .returning({ id: schema.tag.id });
  if (!filas[0]) throw new EtiquetaError(404, "not_found", "Etiqueta no encontrada");
}

/**
 * Todas las etiquetas aplicadas en la organización, agrupadas por conversación.
 * Una consulta por lista, no una por renglón.
 */
export async function etiquetasPorConversacion(
  organizationId: string
): Promise<Map<string, EtiquetaDto[]>> {
  const filas = await getDb()
    .select({
      conversationId: schema.conversationTag.conversationId,
      id: schema.tag.id,
      name: schema.tag.name,
      color: schema.tag.color,
    })
    .from(schema.conversationTag)
    .innerJoin(
      schema.tag,
      and(
        eq(schema.conversationTag.tagId, schema.tag.id),
        eq(schema.tag.organizationId, organizationId)
      )
    )
    .where(scoped(schema.conversationTag.organizationId, organizationId))
    .orderBy(asc(schema.tag.name));

  const mapa = new Map<string, EtiquetaDto[]>();
  for (const fila of filas) {
    const lista = mapa.get(fila.conversationId) ?? [];
    lista.push({ id: fila.id, name: fila.name, color: fila.color });
    mapa.set(fila.conversationId, lista);
  }
  return mapa;
}

/** Deja la conversación EXACTAMENTE con las etiquetas indicadas. */
export async function definirEtiquetasDeConversacion(
  organizationId: string,
  conversationId: string,
  tagIds: string[]
): Promise<EtiquetaDto[]> {
  const db = getDb();
  const ids = [...new Set(tagIds)];

  const conversacion = await db
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  if (!conversacion[0]) {
    throw new EtiquetaError(404, "not_found", "Conversación no encontrada");
  }

  let etiquetas: EtiquetaDto[] = [];
  if (ids.length > 0) {
    const filas = await db
      .select()
      .from(schema.tag)
      .where(
        scoped(
          schema.tag.organizationId,
          organizationId,
          inArray(schema.tag.id, ids)
        )
      )
      .orderBy(asc(schema.tag.name));
    if (filas.length !== ids.length) {
      throw new EtiquetaError(
        422,
        "etiqueta_desconocida",
        "Alguna de las etiquetas no existe en este negocio"
      );
    }
    etiquetas = filas.map(aDto);
  }

  await db.transaction(async (tx) => {
    await tx
      .delete(schema.conversationTag)
      .where(
        scoped(
          schema.conversationTag.organizationId,
          organizationId,
          eq(schema.conversationTag.conversationId, conversationId)
        )
      );
    if (ids.length > 0) {
      await tx.insert(schema.conversationTag).values(
        ids.map((tagId) => ({
          id: newId("conversationTag"),
          organizationId,
          conversationId,
          tagId,
        }))
      );
    }
  });

  return etiquetas;
}
