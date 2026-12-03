import { describe, expect, it } from "vitest";
import {
  COLORES_ETIQUETA,
  NOMBRE_ETIQUETA_MAX,
  nombreEtiquetaValido,
  normalizarColor,
  normalizarNombreEtiqueta,
  textoLegibleSobre,
} from "@/lib/etiquetas";

describe("colores de etiqueta", () => {
  it("normaliza a minúsculas y exige #rrggbb opaco", () => {
    expect(normalizarColor("#25D366")).toBe("#25d366");
    expect(normalizarColor("  #008069 ")).toBe("#008069");
    expect(normalizarColor("#fff")).toBeNull();
    expect(normalizarColor("25d366")).toBeNull();
    expect(normalizarColor("#25d36680")).toBeNull();
    expect(normalizarColor("verde")).toBeNull();
  });

  it("la paleta de partida es válida y no tiene repetidos", () => {
    for (const color of COLORES_ETIQUETA) {
      expect(normalizarColor(color), color).toBe(color);
    }
    expect(new Set(COLORES_ETIQUETA).size).toBe(COLORES_ETIQUETA.length);
  });

  it("elige tinta con contraste: blanca sobre verde profundo, oscura sobre claro", () => {
    expect(textoLegibleSobre("#075e54")).toBe("#ffffff");
    expect(textoLegibleSobre("#111b21")).toBe("#ffffff");
    expect(textoLegibleSobre("#25d366")).toBe("#111b21");
    expect(textoLegibleSobre("#f59e0b")).toBe("#111b21");
    // Un color inválido no debe romper la fila.
    expect(textoLegibleSobre("no-es-color")).toBe("#ffffff");
  });
});

describe("nombre de etiqueta", () => {
  it("recorta y colapsa espacios, sin cambiar mayúsculas", () => {
    expect(normalizarNombreEtiqueta("  Cliente   frecuente ")).toBe(
      "Cliente frecuente"
    );
    expect(normalizarNombreEtiqueta("MAYOREO")).toBe("MAYOREO");
  });

  it("no admite vacío ni pasar del tope", () => {
    expect(nombreEtiquetaValido("   ")).toBe(false);
    expect(nombreEtiquetaValido("Mayoreo")).toBe(true);
    expect(nombreEtiquetaValido("x".repeat(NOMBRE_ETIQUETA_MAX))).toBe(true);
    expect(nombreEtiquetaValido("x".repeat(NOMBRE_ETIQUETA_MAX + 1))).toBe(false);
  });
});
