"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, UserPlus } from "lucide-react";
import { ContactAvatar } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  nombreDeRol,
  PERMISOS_AGENTE,
  type PermisosAgente,
  type RolEquipo,
} from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

type Member = {
  id: string;
  role: string;
  name: string;
  email: string;
  createdAt: string;
};

const ROLES: { value: RolEquipo; label: string; help: string }[] = [
  {
    value: "admin",
    label: "Administrador",
    help: "Configura canales, agente, marca y equipo. Puede todo.",
  },
  {
    value: "member",
    label: "Agente",
    help: "Atiende la Bandeja. Solo puede lo extra que enciendas abajo.",
  },
];

export function TeamClient() {
  const [members, setMembers] = useState<Member[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [permissions, setPermissions] = useState<PermisosAgente | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [role, setRole] = useState<RolEquipo>("member");
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingRole, setSavingRole] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [savingPermissions, setSavingPermissions] = useState(false);
  const [permissionsError, setPermissionsError] = useState<string | null>(null);
  const [permissionsSaved, setPermissionsSaved] = useState(false);

  const refetch = useCallback(async () => {
    const res = await fetch("/api/settings/team").catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as {
      members: Member[];
      canManage: boolean;
      agentPermissions: PermisosAgente;
    };
    setMembers(data.members);
    setCanManage(data.canManage);
    setPermissions(data.agentPermissions);
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  function generatePassword() {
    const alphabet =
      "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint32Array(14);
    crypto.getRandomValues(bytes);
    setTempPassword(
      Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")
    );
  }

  async function create() {
    setSaving(true);
    setError(null);
    setCreated(null);
    const res = await fetch("/api/settings/team", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, email, password: tempPassword, role }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "No se pudo crear la cuenta");
      return;
    }
    setCreated({ email, password: tempPassword });
    setName("");
    setEmail("");
    setTempPassword("");
    setRole("member");
    void refetch();
  }

  async function changeRole(member: Member, next: RolEquipo) {
    if (member.role === next) return;
    setSavingRole(member.id);
    setRoleError(null);
    const res = await fetch(`/api/settings/team/${member.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: next }),
    }).catch(() => null);
    setSavingRole(null);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setRoleError(data?.error?.message ?? "No se pudo cambiar el rol");
      return;
    }
    void refetch();
  }

  async function savePermissions() {
    if (!permissions) return;
    setSavingPermissions(true);
    setPermissionsError(null);
    setPermissionsSaved(false);
    const res = await fetch("/api/settings/team/permissions", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ permissions }),
    }).catch(() => null);
    setSavingPermissions(false);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setPermissionsError(
        data?.error?.message ?? "No se pudieron guardar los permisos"
      );
      return;
    }
    const data = (await res.json()) as { permissions: PermisosAgente };
    setPermissions(data.permissions);
    setPermissionsSaved(true);
  }

  function togglePermission(clave: keyof PermisosAgente, next: boolean) {
    setPermissionsSaved(false);
    setPermissions((prev) => (prev ? { ...prev, [clave]: next } : prev));
  }

  return (
    <div className="max-w-2xl space-y-6">
      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle>Crear cuenta de equipo</CardTitle>
            <CardDescription>
              Sin correos ni invitaciones: comparte tú mismo la contraseña
              temporal con tu compañero (se muestra UNA sola vez).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="team-name">Nombre</Label>
                <Input
                  id="team-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="team-email">Correo</Label>
                <Input
                  id="team-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="team-role">Rol</Label>
              <select
                id="team-role"
                value={role}
                onChange={(e) => setRole(e.target.value as RolEquipo)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft"
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                {ROLES.find((r) => r.value === role)?.help}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="team-password">Contraseña temporal</Label>
              <div className="flex gap-2">
                <Input
                  id="team-password"
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  placeholder="mínimo 8 caracteres"
                />
                <Button variant="outline" onClick={generatePassword}>
                  Generar
                </Button>
              </div>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            {created && (
              <div className="rounded-md border border-success-soft bg-success-tint p-3 text-sm">
                <p className="font-medium text-success-text">Cuenta creada ✓</p>
                <p className="mt-1 text-success-text opacity-90">
                  Comparte estos datos ahora (no se volverán a mostrar):
                  <br />
                  <code>{created.email}</code> · contraseña{" "}
                  <code>{created.password}</code>
                </p>
              </div>
            )}
            <Button
              disabled={
                saving || !name.trim() || !email.trim() || tempPassword.length < 8
              }
              onClick={() => void create()}
            >
              <UserPlus className="h-4 w-4" />
              {saving ? "Creando…" : "Crear cuenta"}
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Miembros
        </p>
        {roleError && <p className="text-sm text-destructive">{roleError}</p>}
        {members.map((m) => {
          const esPropietario = m.role === "owner";
          return (
            <div
              key={m.id}
              className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3"
            >
              <ContactAvatar name={m.name} seed={m.id} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{m.name}</p>
                <p className="text-xs text-muted-foreground">{m.email}</p>
              </div>
              {canManage && !esPropietario ? (
                <select
                  aria-label={`Rol de ${m.name}`}
                  value={m.role}
                  disabled={savingRole === m.id}
                  onChange={(e) =>
                    void changeRole(m, e.target.value as RolEquipo)
                  }
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs font-medium shadow-sm focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft disabled:opacity-50"
                >
                  {ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              ) : (
                <Badge variant={esPropietario ? "default" : "secondary"}>
                  {nombreDeRol(m.role)}
                </Badge>
              )}
            </div>
          );
        })}
      </div>

      {canManage && permissions && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-brand" />
              Permisos del rol Agente
            </CardTitle>
            <CardDescription>
              Todo Agente atiende la Bandeja, responde, asigna y mueve
              tarjetas. Enciende aquí lo que además puede hacer. Los
              administradores y el propietario siempre pueden todo.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="divide-y rounded-md border">
              {PERMISOS_AGENTE.map((permiso) => (
                <li
                  key={permiso.clave}
                  className="flex items-start gap-4 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{permiso.etiqueta}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {permiso.descripcion}
                    </p>
                  </div>
                  <Switch
                    size="sm"
                    label={permiso.etiqueta}
                    checked={permissions[permiso.clave]}
                    onCheckedChange={(next) =>
                      togglePermission(permiso.clave, next)
                    }
                  />
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-3">
              <Button
                size="sm"
                disabled={savingPermissions}
                onClick={() => void savePermissions()}
              >
                {savingPermissions ? "Guardando…" : "Guardar permisos"}
              </Button>
              {permissionsSaved && (
                <span
                  className={cn("text-xs text-primary")}
                  role="status"
                >
                  Guardado ✓
                </span>
              )}
              {permissionsError && (
                <span className="text-xs text-destructive" role="alert">
                  {permissionsError}
                </span>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
