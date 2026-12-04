import { describe, expect, it } from "vitest";
import {
  esDeFila,
  esMia,
  estaCerrada,
  porLlegada,
  VISTAS_BANDEJA,
} from "@/lib/filtros-bandeja";

type Vista = {
  assignedUserId: string | null;
  stageKind: "open" | "won" | "lost" | null;
  closedAt?: string | null;
  firstInboundAt: string | null;
};

const c = (over: Partial<Vista> = {}): Vista => ({
  assignedUserId: null,
  stageKind: "open",
  closedAt: null,
  firstInboundAt: null,
  ...over,
});

describe("vistas de la Bandeja", () => {
  it("«Fila» trae las abiertas sin asesor y deja fuera las asignadas", () => {
    expect(esDeFila(c())).toBe(true);
    expect(esDeFila(c({ assignedUserId: "usr_1" }))).toBe(false);
  });

  it("«Fila» no recicla las cerradas aunque al cerrar se desasigne al asesor", () => {
    expect(esDeFila(c({ closedAt: "2026-12-03T10:00:00.000Z" }))).toBe(false);
    expect(esDeFila(c({ stageKind: "won" }))).toBe(false);
    expect(esDeFila(c({ stageKind: "lost" }))).toBe(false);
  });

  it("«Asignadas a mí» exige persona, coincidencia exacta y chat abierto", () => {
    expect(esMia(c({ assignedUserId: "usr_1" }), "usr_1")).toBe(true);
    expect(esMia(c({ assignedUserId: "usr_2" }), "usr_1")).toBe(false);
    expect(esMia(c({ assignedUserId: null }), "usr_1")).toBe(false);
    expect(esMia(c({ assignedUserId: null }), null)).toBe(false);
    expect(
      esMia(
        c({ assignedUserId: "usr_1", closedAt: "2026-12-03T10:00:00.000Z" }),
        "usr_1"
      )
    ).toBe(false);
    expect(esMia(c({ assignedUserId: "usr_1", stageKind: "won" }), "usr_1")).toBe(
      false
    );
  });

  it("«Cerradas» incluye ganadas, perdidas y chats cerrados manualmente", () => {
    expect(estaCerrada(c({ stageKind: "won" }))).toBe(true);
    expect(estaCerrada(c({ stageKind: "lost" }))).toBe(true);
    expect(
      estaCerrada(
        c({ stageKind: "open", closedAt: "2026-12-03T10:00:00.000Z" })
      )
    ).toBe(true);
    expect(
      estaCerrada(
        c({ stageKind: null, closedAt: "2026-12-03T10:00:00.000Z" })
      )
    ).toBe(true);
    expect(estaCerrada(c({ stageKind: "open", closedAt: null }))).toBe(false);
    expect(estaCerrada(c({ stageKind: null, closedAt: null }))).toBe(false);
  });

  it("«Cerradas» no depende del asesor: una cerrada asignada sigue cerrada", () => {
    expect(
      estaCerrada(
        c({
          assignedUserId: "usr_2",
          closedAt: "2026-12-03T10:00:00.000Z",
        })
      )
    ).toBe(true);
  });

  it("el catálogo de listas tiene las 4 vistas con su emoji", () => {
    expect(VISTAS_BANDEJA.map((v) => v.id)).toEqual([
      "all",
      "fila",
      "mias",
      "cerradas",
    ]);
    for (const v of VISTAS_BANDEJA) {
      expect(v.emoji.length).toBeGreaterThan(0);
    }
  });

  it("la fila se ordena por llegada y no muta la entrada", () => {
    const lista = [
      c({ firstInboundAt: "2026-12-02T12:00:00.000Z" }),
      c({ firstInboundAt: null }),
      c({ firstInboundAt: "2026-12-02T09:00:00.000Z" }),
    ];
    const copia = JSON.stringify(lista);
    expect(porLlegada(lista)).toEqual([lista[2], lista[0], lista[1]]);
    expect(JSON.stringify(lista)).toBe(copia);
  });
});
