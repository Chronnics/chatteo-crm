/**
 * Etiquetas de la Bandeja: nombre y color. Lo comparten Ajustes, el panel de
 * la conversación y la lista, así que la validación y el contraste viven aquí
 * y no en cada pantalla.
 */

export type EtiquetaDto = {
  id: string;
  name: string;
  color: string;
};

/** Tope por organización: una lista infinita deja de servir para filtrar. */
export const TOPE_ETIQUETAS = 30;
/** Tope por conversación: más de un puñado deja de leerse. */
export const TOPE_ETIQUETAS_POR_CHAT = 12;
export const NOMBRE_ETIQUETA_MAX = 32;

/** Paleta de partida. Cualquier #RRGGBB vale; estas solo ahorran el selector. */
export const COLORES_ETIQUETA = [
  "#008069",
  "#25d366",
  "#075e54",
  "#128c7e",
  "#34b7f1",
  "#0b141a",
  "#e53935",
  "#f59e0b",
  "#8e24aa",
  "#3949ab",
  "#00838f",
  "#6d4c41",
] as const;

const COLOR_RE = /^#[0-9a-f]{6}$/i;

/** `#AABBCC` → `#aabbcc`; null si no es un color hexadecimal opaco. */
export function normalizarColor(valor: string): string | null {
  const limpio = valor.trim().toLowerCase();
  return COLOR_RE.test(limpio) ? limpio : null;
}

export function nombreEtiquetaValido(valor: string): boolean {
  const nombre = valor.trim();
  return nombre.length > 0 && nombre.length <= NOMBRE_ETIQUETA_MAX;
}

function canales(color: string): [number, number, number] | null {
  const normalizado = normalizarColor(color);
  if (!normalizado) return null;
  return [
    Number.parseInt(normalizado.slice(1, 3), 16),
    Number.parseInt(normalizado.slice(3, 5), 16),
    Number.parseInt(normalizado.slice(5, 7), 16),
  ];
}

function luminancia([r, g, b]: [number, number, number]): number {
  const lineal = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lineal(r) + 0.7152 * lineal(g) + 0.0722 * lineal(b);
}

/**
 * Tinta legible sobre una etiqueta sólida. Elige blanco o el negro de la
 * paleta de WhatsApp según cuál contraste más, no según un umbral fijo: un
 * amarillo claro pide tinta oscura y un verde profundo, blanca.
 */
export function textoLegibleSobre(color: string): "#ffffff" | "#111b21" {
  const rgb = canales(color);
  if (!rgb) return "#ffffff";
  const l = luminancia(rgb);
  const contrasteBlanco = 1.05 / (l + 0.05);
  const contrasteNegro = (l + 0.05) / 0.05;
  return contrasteBlanco >= contrasteNegro ? "#ffffff" : "#111b21";
}

/** El nombre que se guarda: sin espacios de sobra alrededor. */
export function normalizarNombreEtiqueta(valor: string): string {
  return valor.trim().replace(/\s+/g, " ");
}
