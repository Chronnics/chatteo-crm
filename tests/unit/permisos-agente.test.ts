import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  canConfigure,
  nombreDeRol,
  normalizarPermisosAgente,
  PERMISOS_AGENTE,
  PERMISOS_AGENTE_POR_DEFECTO,
  puede,
  ROLES_EQUIPO,
  type PermisosAgente,
} from "@/lib/auth/roles";

/** Roles del equipo y los permisos que el propietario le enciende al Agente. */

const todos = (valor: boolean): PermisosAgente =>
  Object.fromEntries(
    PERMISOS_AGENTE.map((p) => [p.clave, valor])
  ) as PermisosAgente;

describe("roles del equipo", () => {
  it("el propietario solo puede crear Administradores y Agentes", () => {
    expect(ROLES_EQUIPO).toEqual(["admin", "member"]);
  });

  it("cada rol tiene nombre visible y lo desconocido cae en Agente", () => {
    expect(nombreDeRol("owner")).toBe("Propietario");
    expect(nombreDeRol("admin")).toBe("Administrador");
    expect(nombreDeRol("member")).toBe("Agente");
    expect(nombreDeRol("inventado")).toBe("Agente");
    expect(nombreDeRol(null)).toBe("Agente");
  });

  it("dueño y administrador configuran; el Agente no", () => {
    expect(canConfigure("owner")).toBe(true);
    expect(canConfigure("admin")).toBe(true);
    expect(canConfigure("member")).toBe(false);
    expect(canConfigure(undefined)).toBe(false);
  });
});

describe("permisos del Agente", () => {
  it("el catálogo no tiene claves repetidas y coincide con el default", () => {
    const claves = PERMISOS_AGENTE.map((p) => p.clave);
    expect(new Set(claves).size).toBe(claves.length);
    expect(Object.keys(PERMISOS_AGENTE_POR_DEFECTO).sort()).toEqual(
      [...claves].sort()
    );
    expect(Object.values(PERMISOS_AGENTE_POR_DEFECTO).every((v) => v === false)).toBe(
      true
    );
  });

  it("normaliza: solo claves conocidas y solo true explícito", () => {
    const normal = normalizarPermisosAgente({
      eliminar_conversaciones: true,
      gestionar_etiquetas: "sí",
      gestionar_notas: 1,
      clave_inventada: true,
    });
    expect(normal.eliminar_conversaciones).toBe(true);
    expect(normal.gestionar_etiquetas).toBe(false);
    expect(normal.gestionar_notas).toBe(false);
    expect(Object.keys(normal).sort()).toEqual(
      PERMISOS_AGENTE.map((p) => p.clave).sort()
    );
  });

  it("un valor nulo o basura deja todo apagado", () => {
    expect(normalizarPermisosAgente(null)).toEqual(PERMISOS_AGENTE_POR_DEFECTO);
    expect(normalizarPermisosAgente("x")).toEqual(PERMISOS_AGENTE_POR_DEFECTO);
    expect(normalizarPermisosAgente([true])).toEqual(PERMISOS_AGENTE_POR_DEFECTO);
  });

  it("dueño y administrador pueden todo aunque los permisos estén apagados", () => {
    for (const role of ["owner", "admin"]) {
      for (const permiso of PERMISOS_AGENTE) {
        expect(
          puede({ role, permissions: todos(false) }, permiso.clave),
          `${role} · ${permiso.clave}`
        ).toBe(true);
      }
    }
  });

  it("el Agente solo puede lo encendido, y sin sesión no puede nada", () => {
    const permisos = todos(false);
    permisos.gestionar_etiquetas = true;
    expect(puede({ role: "member", permissions: permisos }, "gestionar_etiquetas")).toBe(
      true
    );
    expect(
      puede({ role: "member", permissions: permisos }, "eliminar_conversaciones")
    ).toBe(false);
    expect(puede({ role: "member", permissions: null }, "gestionar_etiquetas")).toBe(
      false
    );
    expect(puede({ role: "otro", permissions: permisos }, "gestionar_etiquetas")).toBe(
      false
    );
  });
});

/* ============================================================
 * Ruta de Ajustes → Equipo → Permisos del Agente
 * ============================================================ */

const m = vi.hoisted(() => ({
  session: vi.fn(),
  leer: vi.fn(),
  guardar: vi.fn(),
}));

vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<typeof import("@/lib/auth/session")>()),
  requireSession: m.session,
}));
vi.mock("@/server/auth/agent-permissions", () => ({
  permisosDelAgente: m.leer,
  guardarPermisosDelAgente: m.guardar,
}));

import { GET, PUT } from "@/app/api/settings/team/permissions/route";

const pedir = (body: unknown) =>
  PUT(
    new Request("http://localhost/api/settings/team/permissions", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  );

beforeEach(() => {
  vi.clearAllMocks();
  m.session.mockResolvedValue({
    organizationId: "org_a",
    userId: "usr_1",
    role: "owner",
    permissions: PERMISOS_AGENTE_POR_DEFECTO,
  });
  m.leer.mockResolvedValue(PERMISOS_AGENTE_POR_DEFECTO);
  m.guardar.mockImplementation(async (_org: string, value: unknown) =>
    normalizarPermisosAgente(value)
  );
});

describe("GET/PUT /api/settings/team/permissions", () => {
  it("GET devuelve los permisos vigentes y el catálogo", async () => {
    const res = await GET();
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.permissions).toEqual(PERMISOS_AGENTE_POR_DEFECTO);
    expect(data.catalogo.map((p: { clave: string }) => p.clave)).toEqual(
      PERMISOS_AGENTE.map((p) => p.clave)
    );
    expect(m.leer).toHaveBeenCalledWith("org_a");
  });

  it("el propietario los guarda normalizados", async () => {
    const res = await pedir({
      permissions: { eliminar_conversaciones: true },
    });
    expect(res.status).toBe(200);
    expect(m.guardar).toHaveBeenCalledWith("org_a", {
      eliminar_conversaciones: true,
    });
    const data = await res.json();
    expect(data.permissions.eliminar_conversaciones).toBe(true);
    expect(data.permissions.gestionar_etiquetas).toBe(false);
  });

  it("un administrador o un agente reciben 403 y no se guarda nada", async () => {
    for (const role of ["admin", "member"]) {
      m.session.mockResolvedValue({
        organizationId: "org_a",
        userId: "usr_1",
        role,
        permissions: PERMISOS_AGENTE_POR_DEFECTO,
      });
      const res = await pedir({
        permissions: { eliminar_conversaciones: true },
      });
      expect(res.status, role).toBe(403);
    }
    expect(m.guardar).not.toHaveBeenCalled();
  });

  it("una clave desconocida es 422", async () => {
    const res = await pedir({ permissions: { clave_inventada: true } });
    expect(res.status).toBe(422);
    expect(m.guardar).not.toHaveBeenCalled();
  });
});
