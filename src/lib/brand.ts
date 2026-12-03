/**
 * La marca Chatteo. Es una burbuja de chat con tres puntos: el gesto más
 * reconocible de WhatsApp, sin copiar su logo.
 *
 * Vive aquí, sin React, porque la usan dos mundos: los componentes (el trazo
 * del panel lateral y del login) y el servidor (el favicon generado que se
 * sirve como texto). Tener el dibujo en un solo sitio es lo que garantiza que
 * la pestaña y la barra lateral enseñen la MISMA burbuja.
 *
 * El cuerpo se pinta con `currentColor` (así hereda el acento white-label);
 * los puntos son una constante de marca y NO se recalculan con el acento: son
 * lo que la hace reconocible.
 */

/** Burbuja de chat: contorno cerrado con la cola abajo a la izquierda. */
export const BRAND_MARK_BODY =
  "M12 3.4C7.2 3.4 3.3 6.7 3.3 10.8c0 2.3 1.2 4.4 3.2 5.8L5.6 20l4.3-2c.7.1 1.4.2 2.1.2 4.8 0 8.7-3.3 8.7-7.4S16.8 3.4 12 3.4Z";

/**
 * Los tres puntos del «escribiendo…». Cada `h0` es un punto: con
 * `stroke-linecap: round` y este grosor se dibujan como círculos.
 */
export const BRAND_MARK_DOTS = "M8.4 10.8h0M12 10.8h0M15.6 10.8h0";

export const BRAND_MARK_STROKE = 1.9;

export const BRAND_MARK_DOTS_STROKE = 2.6;

/** Verde WhatsApp sobre fondos claros. */
export const BRAND_GREEN = "#128c7e";

/** Verde burbuja sobre el mosaico verde: un tono claro para que no se hunda. */
export const BRAND_GREEN_ON_TILE = "#d9fdd3";

/**
 * ¿Esta instancia es la marca Chatteo? Solo entonces se dibuja el logo: una
 * agencia que rebautizó el CRM para su cliente no debe ver la burbuja de otro
 * producto en su barra lateral ni en su pestaña. Con la marca por defecto
 * ("Chatteo") se ve de inmediato.
 */
export function isChatteoName(name: string): boolean {
  return name.trim().toLowerCase() === "chatteo";
}
