/**
 * Quién puede CONFIGURAR la instancia: conectar el número, pegar la llave de
 * IA, escribir el agente, encenderlo. En la raíz son dos roles: el `owner`
 * que crea la organización en el primer registro y el `admin` que Better Auth
 * conoce. Un `member` del equipo atiende la Bandeja: no puede hacer ninguno
 * de los pasos de la guía de inicio, así que no se le enseña.
 *
 * Desde el panel de Equipo el propietario crea dos tipos de cuenta:
 * `admin` (Administrador) y `member` (Agente). El Agente opera la Bandeja;
 * además, el propietario puede darle permisos puntuales que antes eran solo
 * de administración (borrar conversaciones, etiquetas, respuestas rápidas,
 * notas ajenas y etapas del embudo).
 *
 * Vive en `lib/` porque lo consultan los dos lados: el menú (cliente) y la
 * redirección de la raíz (servidor).
 */

/** Los dos roles que el propietario puede asignar desde Ajustes → Equipo. */
export const ROLES_EQUIPO = ["admin", "member"] as const;
export type RolEquipo = (typeof ROLES_EQUIPO)[number];

/** Cómo se llama cada rol en la interfaz. */
export const NOMBRE_ROL: Record<string, string> = {
  owner: "Propietario",
  admin: "Administrador",
  member: "Agente",
};

export function nombreDeRol(role: string | null | undefined): string {
  return (role && NOMBRE_ROL[role]) || "Agente";
}

/**
 * Catálogo de permisos que el propietario puede encenderle al rol Agente.
 * Las claves son contrato con la columna `organization.agent_permissions`:
 * no se renombran sin migrar los datos.
 */
export const PERMISOS_AGENTE = [
  {
    clave: "eliminar_conversaciones",
    etiqueta: "Eliminar conversaciones",
    descripcion:
      "Borrar un hilo o un contacto completo desde la Bandeja. Es irreversible.",
  },
  {
    clave: "gestionar_etiquetas",
    etiqueta: "Administrar etiquetas",
    descripcion: "Crear, editar y borrar las etiquetas del negocio.",
  },
  {
    clave: "gestionar_respuestas_rapidas",
    etiqueta: "Administrar respuestas rápidas",
    descripcion: "Crear, editar y borrar los atajos que usa todo el equipo.",
  },
  {
    clave: "gestionar_notas",
    etiqueta: "Borrar notas del equipo",
    descripcion:
      "Borrar notas internas escritas por otras personas, no solo las propias.",
  },
  {
    clave: "gestionar_embudo",
    etiqueta: "Administrar etapas del embudo",
    descripcion:
      "Crear, renombrar, reordenar y eliminar etapas del Pipeline.",
  },
] as const;

export type PermisoAgente = (typeof PERMISOS_AGENTE)[number]["clave"];
export type PermisosAgente = Record<PermisoAgente, boolean>;

/** Todo apagado: es el comportamiento histórico de un `member`. */
export const PERMISOS_AGENTE_POR_DEFECTO: PermisosAgente = {
  eliminar_conversaciones: false,
  gestionar_etiquetas: false,
  gestionar_respuestas_rapidas: false,
  gestionar_notas: false,
  gestionar_embudo: false,
};

/**
 * Normaliza lo que venga de la BD o de la red: solo las claves conocidas,
 * solo `true` explícito. Así un JSON viejo o manipulado nunca enciende de
 * más ni rompe la lectura.
 */
export function normalizarPermisosAgente(value: unknown): PermisosAgente {
  const raw =
    typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};
  return Object.fromEntries(
    PERMISOS_AGENTE.map((p) => [p.clave, raw[p.clave] === true])
  ) as PermisosAgente;
}

/** Quién configura la instancia (dueño y administrador). */
export function canConfigure(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/**
 * ¿El sujeto puede hacer esta acción operativa?
 *
 * Dueño y administrador pueden todo. El Agente solo lo que el propietario
 * haya encendido en Ajustes → Equipo. Cualquier otro rol (o una sesión sin
 * permisos cargados) queda fuera.
 */
export function puede(
  sujeto: {
    role: string | null | undefined;
    permissions?: PermisosAgente | null;
  },
  permiso: PermisoAgente
): boolean {
  if (canConfigure(sujeto.role)) return true;
  return sujeto.role === "member" && sujeto.permissions?.[permiso] === true;
}
