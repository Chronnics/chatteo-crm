import { headers } from "next/headers";
import {
  normalizarPermisosAgente,
  type PermisosAgente,
} from "@/lib/auth/roles";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { resolveMembership } from "@/server/auth/on-signup";

export type SessionContext = {
  userId: string;
  organizationId: string;
  role: string;
  /**
   * Permisos extra del rol Agente (`member`) configurados por el propietario.
   * Dueño y administrador los ignoran: `puede()` ya les da todo.
   */
  permissions: PermisosAgente;
};

export class UnauthorizedError extends Error {
  constructor(message = "No autenticado") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

/**
 * Sesión + organización activa para route handlers y server components.
 * Lanza UnauthorizedError si no hay sesión u organización.
 */
export async function requireSession(): Promise<SessionContext> {
  const session = await leerSesion(await headers());
  if (!session) throw new UnauthorizedError();
  // La sesión puede crearse antes de que la membresía exista (registro
  // inicial) — la membresía en BD es la fuente de verdad de org + rol.
  const membership = await resolveMembership(session.user.id);
  if (!membership) {
    throw new UnauthorizedError("Sesión sin organización activa");
  }
  return {
    userId: session.user.id,
    organizationId: membership.organizationId,
    role: membership.role,
    permissions: normalizarPermisosAgente(membership.agentPermissions),
  };
}

/** Igual que requireSession pero devuelve null en vez de lanzar. */
export async function getSessionOrNull(): Promise<SessionContext | null> {
  try {
    return await requireSession();
  } catch {
    return null;
  }
}
