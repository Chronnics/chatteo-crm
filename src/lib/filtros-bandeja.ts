/**
 * 052 — El filtro «Por vencer» de la bandeja y el aviso «Vence en…» de la
 * fila. Puros, para probarlos sin navegador. («Sin responder» se quitó en la
 * enmienda del 2026-10-23.)
 */

/** Margen para contestar antes de que cierre la ventana del canal. */
export const POR_VENCER_MS = 2 * 3_600_000;

type ConVentana = { windowOpen: boolean; windowRemainingMs: number };

/** La ventana sigue abierta pero le quedan 2 h o menos. */
export function porVencer(c: ConVentana): boolean {
  return c.windowOpen && c.windowRemainingMs > 0 && c.windowRemainingMs <= POR_VENCER_MS;
}

/** «Vence en 1 h 20 min» / «Vence en 45 min» / «Vence en menos de 1 min». */
export function etiquetaVence(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "Vence en menos de 1 min";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `Vence en ${m} min`;
  return m === 0 ? `Vence en ${h} h` : `Vence en ${h} h ${m} min`;
}

/* ============================================================
 * Vistas de trabajo de la Bandeja
 * ============================================================ */

export type VistaBandeja =
  | "all"
  | "fila"
  | "mias"
  | "unread"
  | "cerradas";

/** Catálogo de listas de la Bandeja con su emoji de referencia. */
export const VISTAS_BANDEJA: readonly {
  id: VistaBandeja;
  label: string;
  emoji: string;
}[] = [
  { id: "all", label: "Todas", emoji: "💬" },
  { id: "fila", label: "Fila", emoji: "📥" },
  { id: "mias", label: "Asignadas a mí", emoji: "👤" },
  { id: "unread", label: "No leídas", emoji: "📩" },
  { id: "cerradas", label: "Cerradas", emoji: "✅" },
];

type ConVista = {
  nuevoHoy: boolean;
  assignedUserId: string | null;
  stageKind: "open" | "won" | "lost" | null;
  closedAt?: string | null;
  firstInboundAt: string | null;
};

/** «Fila»: el cliente habló por primera vez hoy (zona del negocio). */
export function esDeFila(c: Pick<ConVista, "nuevoHoy">): boolean {
  return c.nuevoHoy;
}

/** «Asignadas a mí»: el lead tiene dueño y es quien está mirando. */
export function esMia(
  c: Pick<ConVista, "assignedUserId">,
  userId: string | null
): boolean {
  return userId !== null && c.assignedUserId === userId;
}

/** «Cerradas»: chat cerrado manualmente o lead fuera del embudo abierto (ganado o perdido). */
export function estaCerrada(
  c: Pick<ConVista, "stageKind" | "closedAt">
): boolean {
  return Boolean(c.closedAt) || c.stageKind === "won" || c.stageKind === "lost";
}

/**
 * La fila se atiende por orden de llegada: primero quien lleva más tiempo
 * esperando su primera respuesta. Sin fecha, al final y estable.
 */
export function porLlegada<T extends Pick<ConVista, "firstInboundAt">>(
  lista: readonly T[]
): T[] {
  return [...lista].sort((a, b) => {
    const ta = a.firstInboundAt ? Date.parse(a.firstInboundAt) : Infinity;
    const tb = b.firstInboundAt ? Date.parse(b.firstInboundAt) : Infinity;
    return ta - tb;
  });
}
