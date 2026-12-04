"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import { Check, Clock3, Hourglass, Inbox, Megaphone, SlidersHorizontal, Search, Sparkles, UserCheck, UserRound, X } from "lucide-react";
import type { ConversationDto } from "@/lib/types";
import { etiquetaDeOrigen, titularDeOrigen } from "@/lib/anuncios";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";
import { ChannelBadge } from "@/components/channel-badge";
import { matchesQuery } from "@/lib/search";
import { cn } from "@/lib/utils";
import { ContactAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { emptyInboxDescription, formatTime, previewText } from "./helpers";
import { EVENTO_BORRADOR, leerBorrador } from "@/lib/borradores";
import { atajoBandeja, esCampoDeTexto, sirveEscribiendo, vecina } from "@/lib/atajos";
import { hayDialogoAbierto } from "@/components/atajos-globales";
import { etiquetaVence, porVencer, esDeFila, esMia, estaCerrada, porLlegada, VISTAS_BANDEJA, type VistaBandeja } from "@/lib/filtros-bandeja";
import { textoLegibleSobre } from "@/lib/etiquetas";
import { fijadosPrimero } from "@/lib/fijados";
import { PinMark, PinRowButton } from "./pin-toggle";
import { ResultadosMensajes, TituloSeccion } from "./resultados-mensajes";
import { buscaEnMensajes } from "@/lib/busqueda-mensajes";
import {
  EVENTO_VER_ESPERANDO,
  estaEsperando,
  minutosDeEspera,
  nivelDeEspera,
  textoMinutos,
} from "@/lib/esperando";
import { useReloj } from "@/components/esperando/estado";
import { COLOR_NIVEL } from "@/components/esperando/aviso-esperando";

/* Puntos de etapa: los tokens del tema, no hex copiados del tema claro —
   así siguen al acento white-label y se recalculan en oscuro. */
const STAGE_DOT: Record<string, string> = {
  Nuevo: "var(--text-3)",
  "En conversación": "var(--accent)",
  Interesado: "var(--warning)",
  Cliente: "var(--success)",
  Perdido: "var(--danger)",
};
const STAGE_DOT_FALLBACK = "var(--text-3)";

/** Miembro del equipo tal como lo devuelve `/api/settings/team`. */
type MiembroEquipo = {
  userId: string;
  name: string | null;
  email?: string | null;
};

/**
 * Foco por teclado de chips y selector: el anillo de `ui/button`, acento
 * sólido separado del control (el elegido ya ES del color del acento y un
 * anillo pegado se fundiría con él). El suave de los campos
 * (`ring-brand-soft`) queda a ~1.3:1 del fondo: aquí no hay borde que cambie
 * de color para compensarlo, y se veía menos que el del navegador.
 */
const FOCO_SEPARADO =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function InboxEmptyState({
  onSeeded,
  channels,
}: {
  onSeeded: () => void;
  channels: readonly Channel[];
}) {
  const [seeding, setSeeding] = useState(false);
  const [failed, setFailed] = useState(false);

  async function seed() {
    setSeeding(true);
    const res = await fetch("/api/seed/demo", { method: "POST" }).catch(
      () => null
    );
    setSeeding(false);
    if (res?.ok) onSeeded();
    else setFailed(true);
  }

  return (
    <EmptyState
      icon={Inbox}
      className="h-full"
      title="Sin conversaciones todavía"
      description={emptyInboxDescription(channels.map((ch) => CHANNEL_LABEL[ch]))}
      action={
        !failed && (
          <Button
            size="sm"
            variant="outline"
            disabled={seeding}
            onClick={() => void seed()}
          >
            <Sparkles className="h-4 w-4" strokeWidth={1.7} />
            {seeding ? "Cargando demo…" : "Cargar datos de demostración"}
          </Button>
        )
      }
    />
  );
}

export function ConversationList({
  conversations: conversationsProp,
  channels,
  currentUserId = null,
  filter: filterProp,
  onFilterChange,
  selectedId,
  onSelect,
  onSeeded,
  onTogglePin,
  onOpenMessage,
}: {
  conversations: ConversationDto[] | null;
  /** Canales encendidos en esta instancia (ADR-001). */
  channels: readonly Channel[];
  /** Quién mira, para «Asignadas a mí». */
  currentUserId?: string | null;
  /** Lista activa (controlada por el sidebar de escritorio). */
  filter?: VistaBandeja;
  onFilterChange?: (v: VistaBandeja) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onSeeded: () => void;
  /** 070 — Fijar o desfijar el chat (de cada usuario). */
  onTogglePin?: (conversation: ConversationDto) => void;
  /** 079 — Abrir un mensaje encontrado por el buscador. Sin él, no se busca en mensajes. */
  onOpenMessage?: (r: { conversationId: string; messageId: string }) => void;
}) {
  const [query, setQuery] = useState("");
  const [filterInterno, setFilterInterno] = useState<VistaBandeja>("all");
  const filter = filterProp ?? filterInterno;
  const setFilter = onFilterChange ?? setFilterInterno;
  // Los minutos de espera avanzan solos; no se pide nada al servidor.
  const ahora = useReloj();
  const [soloPorVencer, setSoloPorVencer] = useState(false);
  const [soloAnuncios, setSoloAnuncios] = useState(false);
  const [menuFiltros, setMenuFiltros] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const panelFiltrosRef = useRef<HTMLDivElement>(null);
  const botonFiltrosRef = useRef<HTMLButtonElement>(null);
  const [posFiltros, setPosFiltros] = useState<{
    top: number;
    right: number;
    maxHeight: number;
  } | null>(null);
  // El filtro por asesor necesita el equipo del negocio. Si la carga falla,
  // la bandeja igual trae el nombre de quien tiene asignado cada lead.
  const [equipo, setEquipo] = useState<MiembroEquipo[]>([]);
  const [asesores, setAsesores] = useState<string[]>([]);
  useEffect(() => {
    let vivo = true;
    fetch("/api/settings/team")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (vivo && d) setEquipo(d.members ?? []);
      })
      .catch(() => null);
    return () => {
      vivo = false;
    };
  }, []);
  // El menú se cierra al hacer clic fuera o con Escape.
  useEffect(() => {
    if (!menuFiltros) return;
    const fuera = (e: MouseEvent) => {
      const objetivo = e.target as Node;
      if (
        menuRef.current?.contains(objetivo) ||
        panelFiltrosRef.current?.contains(objetivo)
      ) {
        return;
      }
      setMenuFiltros(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuFiltros(false);
    };
    // El panel es `fixed`: si la lista hace scroll, se cerraría descolgado.
    const scroll = (e: Event) => {
      if (
        e.target instanceof Node &&
        panelFiltrosRef.current?.contains(e.target)
      ) {
        return;
      }
      setMenuFiltros(false);
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", escape);
    document.addEventListener("scroll", scroll, true);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("scroll", scroll, true);
    };
  }, [menuFiltros]);
  // Se ancla al botón y se limita al alto visible: antes quedaba recortado
  // por la tarjeta y se salía de la pantalla en ventanas bajas.
  useEffect(() => {
    if (!menuFiltros) {
      setPosFiltros(null);
      return;
    }
    const colocar = () => {
      const r = botonFiltrosRef.current?.getBoundingClientRect();
      if (!r) return;
      const margen = 8;
      setPosFiltros({
        top: r.bottom + margen,
        right: Math.max(margen, window.innerWidth - r.right),
        maxHeight: Math.max(200, window.innerHeight - r.bottom - margen * 2),
      });
    };
    colocar();
    window.addEventListener("resize", colocar);
    return () => window.removeEventListener("resize", colocar);
  }, [menuFiltros]);
  const [stage, setStage] = useState<string>("all");
  const [etiqueta, setEtiqueta] = useState<string | null>(null);
  const [inbox, setInbox] = useState<Channel | "all">("all");
  const inputRef = useRef<HTMLInputElement>(null);
  // 077 — El cintillo y el aviso abren «Esperando» con `?vista=esperando` o,
  // si la Bandeja ya está abierta, con un evento. Se quitan los filtros: lo
  // que se ve tiene que ser lo mismo que contó el cintillo.
  const vista = useSearchParams().get("vista");
  useEffect(() => {
    const verFila = () => {
      setFilter("fila");
      setStage("all");
      setEtiqueta(null);
      setSoloPorVencer(false);
      setSoloAnuncios(false);
      setAsesores([]);
      setInbox("all");
      if (inputRef.current) inputRef.current.value = "";
      setQuery("");
    };
    if (vista === "esperando" || vista === "fila") verFila();
    window.addEventListener(EVENTO_VER_ESPERANDO, verFila);
    return () => window.removeEventListener(EVENTO_VER_ESPERANDO, verFila);
  }, [vista, setFilter]);
  // 055 · D3 — Alt+J / Alt+K recorren la lista en el orden que se ve (con los
  // filtros puestos) y «/» lleva al buscador. Se lee lo visible por ref: el
  // oyente se pone una vez.
  const visibleRef = useRef<string[]>([]);
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const atajo = atajoBandeja(e);
      if (atajo !== "siguiente" && atajo !== "anterior" && atajo !== "buscar") return;
      if (!sirveEscribiendo(atajo) && esCampoDeTexto(e.target)) return;
      if (hayDialogoAbierto()) return;
      e.preventDefault();
      if (atajo === "buscar") {
        inputRef.current?.focus();
        return;
      }
      const id = vecina(visibleRef.current, selectedRef.current, atajo === "siguiente" ? 1 : -1);
      if (id) onSelectRef.current(id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // 051 — La lista se repinta cuando un borrador aparece, cambia o se va.
  const [, setBorradores] = useState(0);
  useEffect(() => {
    const avisar = () => setBorradores((v) => v + 1);
    window.addEventListener(EVENTO_BORRADOR, avisar);
    return () => window.removeEventListener(EVENTO_BORRADOR, avisar);
  }, []);

  /**
   * Rescate de lo tecleado ANTES de que hidratara el JS. La caja se pinta en
   * el HTML del servidor, así que se puede escribir en ella mientras carga la
   * página; al montar, React la dejaba vacía y esas pulsaciones se perdían en
   * silencio (el usuario veía la lista entera "sin filtrar"). Por eso el input
   * es NO controlado: el DOM manda y aquí solo adoptamos su valor.
   */
  useEffect(() => {
    const typed = inputRef.current?.value ?? "";
    if (typed) setQuery(typed);
  }, []);

  const loading = conversationsProp === null;
  const conversations = conversationsProp ?? [];
  // Solo NOMBRE y TELÉFONO, como cualquier filtro de contactos. Antes también
  // miraba el preview, y como el agente nombra al dueño en sus propios
  // mensajes, buscar ese nombre devolvía media bandeja. Encima era una
  // búsqueda de mensajes a medias: solo el último de cada hilo, no el historial.
  const searched = conversations.filter(
    (c) =>
      matchesQuery(query, {
        text: [c.contact.name],
        phone: c.contact.phone,
      }) &&
      (stage === "all" || c.stageName === stage) &&
      (etiqueta === null || c.tags.some((t) => t.id === etiqueta)) &&
      (asesores.length === 0 ||
        (c.assignedUserId !== null && asesores.includes(c.assignedUserId)))
  );
  // Etiquetas presentes en la bandeja, en orden alfabético, para el menú.
  const etiquetasDisponibles = (() => {
    const mapa = new Map<string, { id: string; name: string; color: string }>();
    for (const c of conversations) for (const t of c.tags) mapa.set(t.id, t);
    return [...mapa.values()].sort((a, b) => a.name.localeCompare(b.name));
  })();
  // Asesores: el equipo del negocio y, por si la carga falló, quien ya
  // aparece asignado en la bandeja.
  const asesoresDisponibles = (() => {
    const mapa = new Map<string, string>();
    for (const m of equipo) {
      mapa.set(m.userId, m.name?.trim() || m.email || "Sin nombre");
    }
    for (const c of conversations) {
      if (c.assignedUserId && !mapa.has(c.assignedUserId)) {
        mapa.set(c.assignedUserId, c.assignedUserName ?? "Sin nombre");
      }
    }
    return [...mapa.entries()]
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  })();
  // La bandeja elegida es el filtro de AFUERA: cada lista cuenta dentro de
  // ella, no sobre la suma de los dos canales.
  const inInbox =
    inbox === "all" ? searched : searched.filter((c) => c.channel === inbox);
  const inboxCount = (ch: Channel) =>
    searched.filter((c) => c.channel === ch).length;
  // 018: las que abrió un anuncio (o una publicación con botón de WhatsApp).
  const deAnuncios = inInbox.filter((c) => c.anuncio !== null);
  // 052 — A la ventana le quedan 2 h o menos.
  const venciendo = inInbox.filter(porVencer);
  // Lo del menú «Filtrar» se aplica antes de las pestañas: cada lista cuenta
  // dentro de lo filtrado.
  const filtrado = inInbox.filter(
    (c) => (!soloPorVencer || porVencer(c)) && (!soloAnuncios || c.anuncio !== null)
  );
  // Las vistas de trabajo: sin asesor, mías abiertas y cerradas. Se calculan
  // dentro de lo ya filtrado por canal/búsqueda/etapa.
  const fila = porLlegada(filtrado.filter(esDeFila));
  const mias = filtrado.filter((c) => esMia(c, currentUserId));
  const cerradas = filtrado.filter(estaCerrada);
  const visible =
    filter === "fila"
      ? fijadosPrimero(fila)
      : filter === "mias"
        ? fijadosPrimero(mias)
        : filter === "cerradas"
          ? fijadosPrimero(cerradas)
          : fijadosPrimero(filtrado);
  visibleRef.current = visible.map((c) => c.id);
  const conteoPorVista: Record<VistaBandeja, number> = {
    all: filtrado.length,
    fila: fila.length,
    mias: mias.length,
    cerradas: cerradas.length,
  };
  const pestanas = VISTAS_BANDEJA.map((v) => ({
    ...v,
    count: conteoPorVista[v.id],
  }));
  const vistaActual =
    VISTAS_BANDEJA.find((v) => v.id === filter) ?? VISTAS_BANDEJA[0]!;
  const nFiltros =
    (stage !== "all" ? 1 : 0) +
    (etiqueta !== null ? 1 : 0) +
    asesores.length +
    (soloPorVencer ? 1 : 0) +
    (soloAnuncios ? 1 : 0);
  function limpiarFiltros() {
    setStage("all");
    setEtiqueta(null);
    setAsesores([]);
    setSoloPorVencer(false);
    setSoloAnuncios(false);
  }
  // Con un solo canal encendido no hay bandejas que distinguir: ni marca en
  // los renglones ni filtro. La pantalla queda exactamente como antes de 014.
  const multiChannel = channels.length > 1;
  const enMensajes = onOpenMessage !== undefined && buscaEnMensajes(query);

  // Etapas presentes en la bandeja, en el orden en que llegan del pipeline.
  const stages: string[] = [];
  for (const c of conversations) {
    if (c.stageName && !stages.includes(c.stageName)) stages.push(c.stageName);
  }

  function clearQuery() {
    if (inputRef.current) inputRef.current.value = "";
    setQuery("");
    inputRef.current?.focus();
  }

  return (
    // 061 · D3 — El buscador en cápsula, aparte y arriba; debajo, la lista en
    // su tarjeta. En el teléfono va igual, sin el marco alrededor.
    <div className="flex h-full flex-col bg-background lg:gap-[var(--hueco)] lg:bg-transparent">
      <div className="px-4 pt-3 lg:p-0">
        <div className="flex items-center gap-2 rounded-full border border-border-strong bg-chip px-3.5 py-[7px] shadow-sm transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand-soft lg:tarjeta lg:rounded-full lg:border-transparent lg:px-4 lg:py-3">
          <Search className="h-4 w-4 shrink-0 text-text-3" strokeWidth={1.7} />
          <input
            ref={inputRef}
            placeholder={onOpenMessage ? "Buscar chats o mensajes…" : "Buscar por nombre o teléfono…"}
            aria-label="Buscar conversación"
            defaultValue=""
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent text-[13px] outline-none placeholder:text-text-3"
          />
          {query && (
            <button
              onClick={clearQuery}
              aria-label="Limpiar búsqueda"
              className="shrink-0 rounded-full p-0.5 text-text-3 hover:bg-accent hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col bg-background lg:tarjeta lg:overflow-hidden">
      <header className="border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="flex min-w-0 items-center gap-1.5 text-[16px] font-bold tracking-tight">
            <span className="text-[15px] leading-none" aria-hidden="true">
              {vistaActual.emoji}
            </span>
            <span className="truncate">{vistaActual.label}</span>
          </h2>
          <span className="font-mono text-[12px] text-text-3">{visible.length}</span>
          <div className="ml-auto flex items-center gap-1.5">
            {multiChannel && (
              <div className="flex items-center gap-1">
                {channels.map((ch) => {
                  const on = inbox === ch;
                  return (
                    <button
                      key={ch}
                      onClick={() => setInbox(on ? "all" : ch)}
                      aria-pressed={on}
                      title={
                        on
                          ? "Ver todas las bandejas"
                          : `Ver solo ${CHANNEL_LABEL[ch]}`
                      }
                      className={cn(
                        "flex items-center gap-1 rounded-full border py-[3px] pl-[5px] pr-2 text-[11.5px] font-medium transition-colors",
                        FOCO_SEPARADO,
                        on
                          ? "border-brand bg-brand-veil text-foreground"
                          : "text-text-3 hover:bg-accent",
                        inbox !== "all" && !on && "opacity-45"
                      )}
                    >
                      <ChannelBadge
                        channel={ch}
                        className="h-[13px] w-[13px] rounded-[4px]"
                      />
                      {inboxCount(ch)}
                    </button>
                  );
                })}
              </div>
            )}

            <div ref={menuRef} className="relative shrink-0">
              <button
                ref={botonFiltrosRef}
                type="button"
                onClick={() => setMenuFiltros((v) => !v)}
                aria-expanded={menuFiltros}
                aria-haspopup="dialog"
                aria-label={nFiltros > 0 ? `Filtrar · ${nFiltros} activo(s)` : "Filtrar"}
                title={nFiltros > 0 ? `Filtros (${nFiltros} activo${nFiltros > 1 ? "s" : ""})` : "Filtrar conversaciones"}
                className={cn(
                  "relative flex h-7 w-7 items-center justify-center rounded-full border transition-all select-none cursor-pointer",
                  FOCO_SEPARADO,
                  nFiltros > 0
                    ? "border-brand bg-brand text-brand-fg shadow-xs"
                    : "border-border/80 bg-chip text-text-2 hover:bg-subtle hover:text-foreground"
                )}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={2} />
                {nFiltros > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-text px-1 font-mono text-[9px] font-bold text-brand-tint ring-1 ring-background">
                    {nFiltros}
                  </span>
                )}
              </button>
              {menuFiltros &&
                createPortal(
                  <div
                    ref={panelFiltrosRef}
                    role="dialog"
                    aria-label="Filtros de la bandeja"
                    style={{
                      top: posFiltros?.top ?? -9999,
                      right: posFiltros?.right ?? 8,
                      maxHeight: posFiltros?.maxHeight ?? "70vh",
                    }}
                    className="fixed z-50 w-[min(320px,calc(100vw-2rem))] space-y-3.5 overflow-y-auto overscroll-contain rounded-2xl border border-border-strong bg-popover p-3.5 text-popover-foreground shadow-pop"
                  >
                  <div className="flex items-center justify-between border-b border-border pb-2.5">
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="h-4 w-4 text-brand" strokeWidth={2} />
                      <span className="text-[13px] font-bold">Filtros</span>
                      {nFiltros > 0 && (
                        <span className="rounded-full bg-brand-tint px-2 py-0.5 text-[11px] font-semibold text-brand-text">
                          {nFiltros} activo{nFiltros > 1 ? "s" : ""}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {nFiltros > 0 && (
                        <button
                          type="button"
                          onClick={limpiarFiltros}
                          className="text-[11.5px] font-medium text-brand hover:underline"
                        >
                          Limpiar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setMenuFiltros(false)}
                        aria-label="Cerrar filtros"
                        className="rounded-full p-1 text-text-3 hover:bg-subtle hover:text-foreground"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {stages.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="kicker text-[11px] text-text-3">Etapa</span>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setStage("all")}
                          aria-pressed={stage === "all"}
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-all",
                            stage === "all"
                              ? "border-brand bg-brand-tint text-brand-text font-semibold shadow-xs"
                              : "border-border bg-background text-text-2 hover:bg-subtle"
                          )}
                        >
                          Toda etapa
                        </button>
                        {stages.map((s) => {
                          const seleccionada = stage === s;
                          return (
                            <button
                              key={s}
                              type="button"
                              onClick={() => setStage(seleccionada ? "all" : s)}
                              aria-pressed={seleccionada}
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-all",
                                seleccionada
                                  ? "border-brand bg-brand-tint text-brand-text font-semibold shadow-xs"
                                  : "border-border bg-background text-text-2 hover:bg-subtle"
                              )}
                            >
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ background: STAGE_DOT[s] ?? STAGE_DOT_FALLBACK }}
                              />
                              <span>{s}</span>
                              {seleccionada && <Check className="h-3 w-3 shrink-0" strokeWidth={2.4} />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(etiquetasDisponibles.length > 0 || etiqueta !== null) && (
                    <div className="space-y-1.5">
                      <span className="kicker text-[11px] text-text-3">Etiquetas</span>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEtiqueta(null)}
                          aria-pressed={etiqueta === null}
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-all",
                            etiqueta === null
                              ? "border-brand bg-brand-tint text-brand-text font-semibold shadow-xs"
                              : "border-border bg-background text-text-2 hover:bg-subtle"
                          )}
                        >
                          Todas
                        </button>
                        {etiquetasDisponibles.map((t) => {
                          const seleccionada = etiqueta === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() =>
                                setEtiqueta(seleccionada ? null : t.id)
                              }
                              aria-pressed={seleccionada}
                              className={cn(
                                "inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-all",
                                seleccionada
                                  ? "border-brand bg-brand-tint text-brand-text font-semibold ring-1 ring-brand/30"
                                  : "border-border bg-background text-text-2 hover:bg-subtle"
                              )}
                            >
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: t.color }}
                              />
                              <span className="truncate">{t.name}</span>
                              {seleccionada && <Check className="h-3 w-3 shrink-0" strokeWidth={2.4} />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {asesoresDisponibles.length > 0 && (
                    <div className="space-y-1.5 border-t border-border pt-2.5">
                      <span className="kicker text-[11px] text-text-3">
                        Asesor
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setAsesores([])}
                          aria-pressed={asesores.length === 0}
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-all",
                            asesores.length === 0
                              ? "border-brand bg-brand-tint text-brand-text font-semibold shadow-xs"
                              : "border-border bg-background text-text-2 hover:bg-subtle"
                          )}
                        >
                          Todos
                        </button>
                        {asesoresDisponibles.map((a) => {
                          const seleccionado = asesores.includes(a.id);
                          return (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() =>
                                setAsesores((prev) =>
                                  seleccionado
                                    ? prev.filter((id) => id !== a.id)
                                    : [...prev, a.id]
                                )
                              }
                              aria-pressed={seleccionado}
                              title={a.nombre}
                              className={cn(
                                "inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-all",
                                seleccionado
                                  ? "border-brand bg-brand-tint text-brand-text font-semibold ring-1 ring-brand/30"
                                  : "border-border bg-background text-text-2 hover:bg-subtle"
                              )}
                            >
                              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-info-tint text-[9px] font-bold text-info-text">
                                {a.nombre.trim().charAt(0).toUpperCase() || "?"}
                              </span>
                              <span className="truncate">{a.nombre}</span>
                              {seleccionado && (
                                <Check
                                  className="h-3 w-3 shrink-0"
                                  strokeWidth={2.4}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(venciendo.length > 0 || soloPorVencer || deAnuncios.length > 0 || soloAnuncios) && (
                    <div className="space-y-1.5 border-t border-border pt-2.5">
                      <span className="kicker text-[11px] text-text-3">Opciones</span>
                      <div className="space-y-1.5">
                        {(venciendo.length > 0 || soloPorVencer) && (
                          <button
                            type="button"
                            onClick={() => setSoloPorVencer((v) => !v)}
                            aria-pressed={soloPorVencer}
                            className={cn(
                              "flex w-full items-center justify-between rounded-xl border p-2 text-left text-[12px] transition-all",
                              soloPorVencer
                                ? "border-brand bg-brand-tint text-brand-text font-semibold"
                                : "border-border bg-background text-text-2 hover:bg-subtle"
                            )}
                          >
                            <span className="flex items-center gap-2">
                              <Clock3 className="h-3.5 w-3.5 text-warning" strokeWidth={1.8} />
                              <span>Por vencer ventana (2 h)</span>
                            </span>
                            <span className="font-mono text-[11px] text-text-3">{venciendo.length}</span>
                          </button>
                        )}
                        {(deAnuncios.length > 0 || soloAnuncios) && (
                          <button
                            type="button"
                            onClick={() => setSoloAnuncios((v) => !v)}
                            aria-pressed={soloAnuncios}
                            className={cn(
                              "flex w-full items-center justify-between rounded-xl border p-2 text-left text-[12px] transition-all",
                              soloAnuncios
                                ? "border-brand bg-brand-tint text-brand-text font-semibold"
                                : "border-border bg-background text-text-2 hover:bg-subtle"
                            )}
                          >
                            <span className="flex items-center gap-2">
                              <Megaphone className="h-3.5 w-3.5 text-brand" strokeWidth={1.8} />
                              <span>De anuncios de Meta</span>
                            </span>
                            <span className="font-mono text-[11px] text-text-3">{deAnuncios.length}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {stages.length === 0 &&
                    asesoresDisponibles.length === 0 &&
                    venciendo.length === 0 &&
                    deAnuncios.length === 0 && (
                      <p className="text-center text-[12px] text-text-3">
                        No hay filtros adicionales disponibles.
                      </p>
                    )}
                  </div>,
                  document.body
                )}
            </div>
          </div>
        </div>

        {/* En móvil/tablet las listas se muestran en tira horizontal con emojis;
            en escritorio viven en el sidebar lateral izquierdo. */}
        <div
          role="tablist"
          aria-label="Qué conversaciones ver"
          className="mt-2.5 flex items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:hidden"
        >
          {pestanas.map((f) => {
            const activo = filter === f.id;
            return (
              <button
                key={f.id}
                role="tab"
                aria-selected={activo}
                onClick={() => setFilter(f.id)}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium transition-all select-none cursor-pointer",
                  FOCO_SEPARADO,
                  activo
                    ? "bg-brand text-brand-fg font-semibold shadow-xs"
                    : "bg-chip text-text-2 border border-border/80 hover:bg-subtle hover:text-foreground"
                )}
              >
                <span className="text-[13px] leading-none" aria-hidden="true">
                  {f.emoji}
                </span>
                <span>{f.label}</span>
                {f.count > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.2 font-mono text-[10.5px] font-medium",
                      activo
                        ? "bg-black/15 text-brand-fg dark:bg-white/20"
                        : "text-text-3 font-normal"
                    )}
                  >
                    {f.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {nFiltros > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-text-3">Filtros:</span>
            {stage !== "all" && (
              <FiltroPuesto texto={`Etapa: ${stage}`} onQuitar={() => setStage("all")} />
            )}
            {etiqueta !== null && (
              <FiltroPuesto
                texto={`Etiqueta: ${
                  etiquetasDisponibles.find((t) => t.id === etiqueta)?.name ?? "…"
                }`}
                onQuitar={() => setEtiqueta(null)}
              />
            )}
            {asesores.map((id) => (
              <FiltroPuesto
                key={id}
                texto={`Asesor: ${
                  asesoresDisponibles.find((a) => a.id === id)?.nombre ?? "…"
                }`}
                onQuitar={() =>
                  setAsesores((prev) => prev.filter((x) => x !== id))
                }
              />
            ))}
            {soloPorVencer && (
              <FiltroPuesto texto="Por vencer" onQuitar={() => setSoloPorVencer(false)} />
            )}
            {soloAnuncios && (
              <FiltroPuesto texto="De anuncios" onQuitar={() => setSoloAnuncios(false)} />
            )}
            <button
              type="button"
              onClick={limpiarFiltros}
              className="text-[11px] font-medium text-brand hover:underline"
            >
              Borrar todos
            </button>
          </div>
        )}
      </header>

      <div className="flex-1 overflow-y-auto">
        {/* 079 — Desde 3 letras, los mensajes van en su propia sección, debajo:
            nunca filtran la lista de chats. */}
        {enMensajes && <TituloSeccion>Chats</TituloSeccion>}
        {loading ? (
          <p className="p-6 text-center text-xs text-text-3">Cargando…</p>
        ) : conversations.length === 0 ? (
          <InboxEmptyState onSeeded={onSeeded} channels={channels} />
        ) : visible.length === 0 ? (
          <p className="p-6 text-center text-xs text-text-3">
            {/* 028: un canal en el que nadie ha escrito no es una búsqueda fallida. */}
            {inbox !== "all" &&
            !query &&
            filter === "all" &&
            nFiltros === 0 &&
            !conversations.some((c) => c.channel === inbox)
              ? `Nadie ha escrito por ${CHANNEL_LABEL[inbox]} todavía.`
              : filter === "fila"
                ? "No hay conversaciones abiertas sin asesor."
                : filter === "mias"
                  ? "No tienes conversaciones abiertas asignadas."
                  : filter === "cerradas"
                    ? "Todavía no hay conversaciones cerradas."
                    : "Sin resultados para este filtro."}
          </p>
        ) : (
          <ul data-lista-chats>
            {visible.map((c) => {
              const unread = c.unreadCount > 0;
              const active = selectedId === c.id;
              const minutos = estaEsperando(c, ahora) ? minutosDeEspera(c.espera!.desde, ahora) : null;
              return (
                <li key={c.id} className="group relative border-b border-border">
                  <button
                    onClick={() => onSelect(c.id)}
                    // 055 — Cuál está abierta, para Alt+J/K y los lectores de pantalla.
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "flex w-full items-start gap-[11px] px-4 py-[var(--row-py)] text-left transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      active ? "bg-[var(--bg-active)]" : "hover:bg-row-hover"
                    )}
                  >
                    <span className="relative shrink-0">
                      <ContactAvatar name={c.contact.name} seed={c.contact.id} size="lg" />
                      {c.windowOpen && (
                        <span className="absolute bottom-0 right-0 h-[11px] w-[11px] rounded-full border-[2.5px] border-background bg-success" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          {multiChannel && <ChannelBadge channel={c.channel} />}
                          <span
                            className={cn(
                              "truncate text-sm",
                              unread ? "font-semibold" : "font-medium"
                            )}
                          >
                            {c.contact.name}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "flex shrink-0 items-center gap-1 font-mono text-[10.5px] tracking-[0.02em]",
                            unread ? "font-semibold text-brand-ink" : "text-text-3"
                          )}
                        >
                          <PinMark pinned={Boolean(c.pinnedAt)} />
                          {formatTime(c.lastMessageAt)}
                        </span>
                      </span>
                      <span className="mt-0.5 flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-[13px]",
                            unread ? "font-medium text-text-2" : "text-text-3"
                          )}
                        >
                          {(() => {
                            // 051 — Como WhatsApp: lo que quedó a medias se ve.
                            const borrador = leerBorrador("responder", c.id);
                            return borrador ? (
                              <>
                                <span className="font-semibold text-brand-ink">Borrador:</span>{" "}
                                {borrador.replace(/\s+/g, " ")}
                              </>
                            ) : (
                              previewText(c.preview)
                            );
                          })()}
                        </span>
                        {unread && (
                          <span className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-[10.5px] font-semibold text-brand-fg">
                            {c.unreadCount}
                          </span>
                        )}
                      </span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {c.stageName && (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-chip px-2 py-0.5 text-[11px] font-medium text-text-2">
                            <span
                              className="h-[7px] w-[7px] rounded-full"
                              style={{
                                background: STAGE_DOT[c.stageName] ?? STAGE_DOT_FALLBACK,
                              }}
                            />
                            {c.stageName}
                          </span>
                        )}
                        {c.tags.slice(0, 2).map((t) => (
                          <span
                            key={t.id}
                            title={t.name}
                            className="inline-flex max-w-[130px] items-center rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{
                              backgroundColor: t.color,
                              color: textoLegibleSobre(t.color),
                            }}
                          >
                            <span className="truncate">{t.name}</span>
                          </span>
                        ))}
                        {c.tags.length > 2 && (
                          <span
                            className="inline-flex items-center rounded-full border border-border-strong bg-chip px-1.5 py-0.5 text-[11px] font-semibold text-text-2"
                            title={c.tags.slice(2).map((t) => t.name).join(", ")}
                          >
                            +{c.tags.length - 2}
                          </span>
                        )}
                        {unread && (
                          <span
                            data-no-leida
                            className="inline-flex items-center gap-1 rounded-full border border-brand/25 bg-brand-tint px-2 py-0.5 text-[11px] font-semibold text-brand-text"
                          >
                            <span className="h-[7px] w-[7px] rounded-full bg-brand" />
                            Sin leer
                          </span>
                        )}
                        {c.closedAt && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-brand/25 bg-brand-tint px-2 py-0.5 text-[11px] font-medium text-brand-text">
                            Cerrada
                          </span>
                        )}
                        {c.assignedUserId && c.assignedUserName && (
                          <span
                            title={`Asignada a ${c.assignedUserName}`}
                            className="inline-flex max-w-[150px] items-center gap-1 rounded-full border border-info-soft bg-info-tint px-2 py-0.5 text-[11px] font-medium text-info-text"
                          >
                            <UserCheck className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                            <span className="truncate">{c.assignedUserName}</span>
                          </span>
                        )}
                        {porVencer(c) && (
                          // 052 — Pasada la ventana, solo con plantilla: se avisa antes.
                          <span
                            data-vence
                            className="inline-flex items-center gap-1 rounded-full border border-warning-soft bg-warning-tint px-2 py-0.5 text-[11px] font-semibold text-warning-text"
                          >
                            <Clock3 className="h-3 w-3" strokeWidth={1.8} />
                            {etiquetaVence(c.windowRemainingMs)}
                          </span>
                        )}
                        {minutos !== null ? (
                          // 077 — Espera a una persona: cuánto lleva, con color.
                          <span
                            data-espera={minutos}
                            title="Espera a una persona desde su primer mensaje sin respuesta"
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                              COLOR_NIVEL[nivelDeEspera(minutos)]
                            )}
                          >
                            <Hourglass className="h-3 w-3" strokeWidth={1.8} />
                            Espera · {textoMinutos(minutos)}
                          </span>
                        ) : (
                          c.handoffAt && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-warning-soft bg-warning-tint px-2 py-0.5 text-[11px] text-warning-text">
                              <UserRound className="h-3 w-3" strokeWidth={1.7} />
                              Atención humana
                            </span>
                          )
                        )}
                        {c.anuncio && (
                          <span
                            className="inline-flex min-w-0 items-center gap-1 rounded-full border border-info-soft bg-info-tint px-2 py-0.5 text-[11px] text-info-text"
                            title={titularDeOrigen(c.anuncio.headline, c.anuncio.sourceType)}
                          >
                            <Megaphone className="h-3 w-3 shrink-0" strokeWidth={1.7} />
                            <span className="truncate">
                              {etiquetaDeOrigen(c.anuncio.sourceType)}
                              {c.anuncio.headline ? ` · ${c.anuncio.headline}` : ""}
                            </span>
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                  {onTogglePin && (
                    <PinRowButton pinned={Boolean(c.pinnedAt)} onToggle={() => onTogglePin(c)} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {enMensajes && (
          <ResultadosMensajes query={query} multiChannel={multiChannel} onOpen={onOpenMessage!} />
        )}
      </div>
      </div>
    </div>
  );
}

/** 052 (enmienda) — Un filtro puesto desde «Filtrar», con su ✕ para quitarlo. */
function FiltroPuesto({ texto, onQuitar }: { texto: string; onQuitar: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-brand/25 bg-brand-tint py-0.5 pl-2.5 pr-1.5 text-[11.5px] font-medium text-brand-text transition-colors">
      <span>{texto}</span>
      <button
        type="button"
        onClick={onQuitar}
        aria-label={`Quitar filtro ${texto}`}
        className="rounded-full p-0.5 text-brand-text/75 hover:bg-brand/15 hover:text-brand-text"
      >
        <X className="h-3 w-3" strokeWidth={2.2} />
      </button>
    </span>
  );
}
