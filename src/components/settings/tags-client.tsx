"use client";

import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  COLORES_ETIQUETA,
  NOMBRE_ETIQUETA_MAX,
  TOPE_ETIQUETAS,
  textoLegibleSobre,
  type EtiquetaDto,
} from "@/lib/etiquetas";
import { cn } from "@/lib/utils";

/**
 * Ajustes → Etiquetas. Se crean aquí y se aplican desde el panel de la
 * conversación; la Bandeja las pinta y las usa como filtro.
 */
export function TagsClient() {
  const [lista, setLista] = useState<EtiquetaDto[] | null>(null);
  const [puedeEditar, setPuedeEditar] = useState(false);
  // `null` = cerrado; `""` = creando; un id = editando esa.
  const [editando, setEditando] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [color, setColor] = useState<string>(COLORES_ETIQUETA[0]);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    const res = await fetch("/api/tags").catch(() => null);
    if (!res?.ok) return;
    const d = (await res.json()) as {
      tags: EtiquetaDto[];
      puedeEditar: boolean;
    };
    setLista(d.tags);
    setPuedeEditar(d.puedeEditar);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  function abrir(t: EtiquetaDto | null) {
    setEditando(t?.id ?? "");
    setNombre(t?.name ?? "");
    setColor(t?.color ?? COLORES_ETIQUETA[0]);
    setError(null);
  }

  async function guardar() {
    setGuardando(true);
    setError(null);
    const nueva = editando === "";
    const res = await fetch(nueva ? "/api/tags" : `/api/tags/${editando}`, {
      method: nueva ? "POST" : "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: nombre, color }),
    }).catch(() => null);
    setGuardando(false);
    if (!res?.ok) {
      const d = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(d?.error?.message ?? "No se pudo guardar. Revisa la conexión.");
      return;
    }
    setEditando(null);
    void cargar();
  }

  async function borrar(t: EtiquetaDto) {
    if (!window.confirm(`¿Borrar la etiqueta «${t.name}»? Se quitará de todos los chats.`))
      return;
    const res = await fetch(`/api/tags/${t.id}`, { method: "DELETE" }).catch(
      () => null
    );
    if (res?.ok) void cargar();
  }

  return (
    <div className="max-w-3xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Etiquetas</CardTitle>
          <CardDescription>
            Para separar lo que importa de un vistazo: mayoreo, cotización,
            cliente frecuente, urgente… Se aplican desde la Bandeja, en los
            detalles de cada conversación, y luego se filtran ahí mismo con el
            botón <span className="font-semibold">Filtrar</span>. Cada etiqueta
            tiene su color.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {lista === null ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : lista.length === 0 && editando === null ? (
            <p className="text-sm text-text-2">
              Aún no hay etiquetas. Crea la primera para clasificar tus chats.
            </p>
          ) : (
            <ul className="divide-y rounded-md border">
              {lista.map((t) => (
                <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span
                    className="inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-[12.5px] font-semibold"
                    style={{
                      backgroundColor: t.color,
                      color: textoLegibleSobre(t.color),
                    }}
                  >
                    <span className="truncate">{t.name}</span>
                  </span>
                  {puedeEditar && (
                    <span className="ml-auto flex shrink-0 items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Editar ${t.name}`}
                        onClick={() => abrir(t)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Borrar ${t.name}`}
                        onClick={() => void borrar(t)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}

          {puedeEditar && editando === null && (
            <Button
              variant="outline"
              size="sm"
              disabled={lista !== null && lista.length >= TOPE_ETIQUETAS}
              onClick={() => abrir(null)}
            >
              <Plus className="h-4 w-4" /> Nueva etiqueta
            </Button>
          )}

          {puedeEditar && editando !== null && (
            <div className="space-y-3 rounded-md border bg-subtle p-3" data-testid="form-etiqueta">
              <div className="space-y-1.5">
                <Label htmlFor="tag-nombre">Nombre</Label>
                <Input
                  id="tag-nombre"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Mayoreo"
                  maxLength={NOMBRE_ETIQUETA_MAX}
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <Label>Color</Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {COLORES_ETIQUETA.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Color ${c}`}
                      aria-pressed={color === c}
                      onClick={() => setColor(c)}
                      className={cn(
                        "h-7 w-7 rounded-full border-2 transition-transform hover:scale-105",
                        color === c
                          ? "border-foreground ring-2 ring-ring ring-offset-2 ring-offset-background"
                          : "border-transparent"
                      )}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <label className="ml-1 inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-text-2">
                    <input
                      type="color"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      className="h-7 w-9 cursor-pointer rounded border border-border-strong bg-background p-0.5"
                      aria-label="Elegir otro color"
                    />
                    Otro
                  </label>
                </div>
              </div>

              <div className="space-y-1">
                <span className="kicker text-text-3">Vista previa</span>
                <div>
                  <span
                    className="inline-flex items-center rounded-full px-2.5 py-1 text-[12.5px] font-semibold"
                    style={{
                      backgroundColor: color,
                      color: textoLegibleSobre(color),
                    }}
                  >
                    {nombre.trim() || "Etiqueta"}
                  </span>
                </div>
              </div>

              {error && (
                <p role="alert" className="text-xs text-destructive">
                  {error}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={guardando || !nombre.trim()}
                  onClick={() => void guardar()}
                >
                  {guardando ? "Guardando…" : "Guardar"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={guardando}
                  onClick={() => setEditando(null)}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          )}

          {puedeEditar && lista !== null && lista.length >= TOPE_ETIQUETAS && (
            <p className="text-xs text-text-3">
              Llegaste al tope de {TOPE_ETIQUETAS} etiquetas. Borra una para crear otra.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
