"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, ChevronLeft, PanelRight, RotateCcw } from "lucide-react";
import { cn, formatPhone } from "@/lib/utils";
import {
  esDeFila,
  esMia,
  estaCerrada,
  VISTAS_BANDEJA,
  type VistaBandeja,
} from "@/lib/filtros-bandeja";
import { ContactAvatar } from "@/components/avatar";
import type { NotaDto } from "@/lib/notas";
import type { EventoHiloDto } from "@/lib/eventos-hilo";
import type {
  ConversationDto,
  MessageDto,
  QuotedMessageDto,
} from "@/lib/types";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";
import { canalReacciona, MOTIVO_VENTANA_CERRADA, type ReaccionDto } from "@/lib/reacciones";
import { ChannelBadge } from "@/components/channel-badge";
import { useEvents } from "@/components/use-events";
import { ConversationList } from "./conversation-list";
import { useFijar } from "./use-fijar";
import { PinHeaderButton } from "./pin-toggle";
import { MessageThread } from "./message-thread";
import { Composer } from "./composer";
import {
  EVENTO_ABRIR_CONVERSACION,
  setConversacionAbierta,
} from "@/components/avisos-de-mensajes";
import { citaDe, PEDIR_EN_TEXTO } from "./helpers";
import { marcarBandejaMontada, publicarLista, unaALaVez } from "@/lib/lista-compartida";
import { ContactPanel } from "./contact-panel";

/**
 * Texto que ya salió del compositor pero cuyo POST todavía viaja. Existe solo
 * en el cliente: se pinta como burbuja "enviando" para que escribir el
 * siguiente renglón no espere a Meta (~1,5 s de ida y vuelta).
 */
type PendingOut = {
  id: string;
  conversationId: string;
  text: string;
  /** 039: la cita viaja también en la burbuja provisional. */
  replyTo: QuotedMessageDto | null;
  createdAt: string;
};

/**
 * `xl` es el umbral donde caben las tres columnas (lista + hilo + detalles).
 * Debajo, el panel de detalles flota sobre el hilo. Debe coincidir con el
 * breakpoint `xl:` que usan las clases de la sección de detalles.
 */
const PANEL_MEDIA_QUERY = "(min-width: 1280px)";
const isWideEnoughForPanel = () =>
  typeof window !== "undefined" && window.matchMedia(PANEL_MEDIA_QUERY).matches;

export function InboxClient({
  channels,
  canDelete = false,
  currentUserId = null,
}: {
  channels: readonly Channel[];
  /** 026 — Eliminar es irreversible: solo quien administra ve la opción. */
  canDelete?: boolean;
  /** Quién mira: alimenta «Asignadas a mí» y el selector de asignación. */
  currentUserId?: string | null;
}) {
  const multiChannel = channels.length > 1;
  const [conversations, setConversations] = useState<ConversationDto[] | null>(
    null
  );
  const [vista, setVista] = useState<VistaBandeja>("all");
  const [cambiandoCierre, setCambiandoCierre] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageDto[]>([]);
  // 050 — Las notas internas de la conversación abierta.
  const [notas, setNotas] = useState<NotaDto[]>([]);
  // 054 — Cambios de etapa y traspaso, para pintarlos en el hilo.
  const [eventos, setEventos] = useState<EventoHiloDto[]>([]);
  const [pending, setPending] = useState<PendingOut[]>([]);
  // 039: el mensaje al que se está respondiendo citando.
  const [replyTo, setReplyTo] = useState<MessageDto | null>(null);
  // 074: texto sugerido para la caja (pedir en texto un mensaje no soportado).
  const [draft, setDraft] = useState<{
    conversationId: string;
    text: string;
    nonce: number;
  } | null>(null);
  // Arranca cerrado: en pantallas angostas el panel de detalles es un cajón
  // ENCIMA del hilo, así que abrirlo por defecto taparía la conversación. El
  // efecto de abajo lo abre solo si de veras hay tres columnas de ancho.
  const [panelOpen, setPanelOpen] = useState(false);
  // Se incrementa con cada evento SSE que puede cambiar la etapa/lead o el
  // estado del agente: el panel de detalles lo observa y refetch en vivo.
  const [detailRev, setDetailRev] = useState(0);

  useEffect(() => {
    if (!isWideEnoughForPanel()) return;
    setPanelOpen(localStorage.getItem("vocero.panelOpen") !== "false");
  }, []);
  const togglePanel = useCallback((open: boolean) => {
    setPanelOpen(open);
    // La preferencia es de escritorio: abrir el cajón en el teléfono no debe
    // reescribir cómo queda la Bandeja en la computadora.
    if (isWideEnoughForPanel()) {
      localStorage.setItem("vocero.panelOpen", String(open));
    }
  }, []);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  // 045 — El aviso sonoro no suena por la conversación que ya estás mirando.
  useEffect(() => {
    setConversacionAbierta(selectedId);
    return () => setConversacionAbierta(null);
  }, [selectedId]);
  const lastFetchRef = useRef<string | null>(null);
  const tmpSeq = useRef(0);
  // Los envíos salen en fila: el compositor ya no espera, pero WhatsApp debe
  // recibir "hola" antes que el renglón siguiente. Sin esta cadena, dos POST
  // simultáneos pueden llegar a Meta en desorden.
  const sendQueue = useRef<Promise<unknown>>(Promise.resolve());

  const refetchConversations = useCallback(async () => {
    const res = await fetch("/api/conversations", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { conversations: ConversationDto[] };
    setConversations(data.conversations);
    lastFetchRef.current = new Date().toISOString();
    // 064 — El menú y Ctrl+K toman la lista de aquí en vez de pedir otra.
    publicarLista(data.conversations);
  }, []);
  // 070 — Chats fijados (de cada usuario).
  const fijar = useFijar(conversations, setConversations, refetchConversations);

  // 064 — Los eventos en vivo recargan la lista juntos: una ráfaga de
  // mensajes es una petición, no una por evento, y nunca dos a la vez.
  const refetchJunta = useMemo(() => unaALaVez(refetchConversations), [refetchConversations]);
  useEffect(() => marcarBandejaMontada(), []);

  const refetchMessages = useCallback(async (conversationId: string) => {
    const res = await fetch(
      `/api/conversations/${conversationId}/messages`,
      { cache: "no-store" }
    ).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { messages: MessageDto[] };
    if (selectedIdRef.current !== conversationId) return;
    setMessages((prev) =>
      prev.length === data.messages.length &&
      prev[prev.length - 1]?.id === data.messages[data.messages.length - 1]?.id &&
      prev[prev.length - 1]?.status === data.messages[data.messages.length - 1]?.status &&
      prev[prev.length - 1]?.editedAt === data.messages[data.messages.length - 1]?.editedAt
        ? prev
        : data.messages
    );
  }, []);

  const refetchNotas = useCallback(async (conversationId: string) => {
    const res = await fetch(`/api/conversations/${conversationId}/notes`, {
      cache: "no-store",
    }).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { notas: NotaDto[] };
    if (selectedIdRef.current === conversationId) setNotas(data.notas);
  }, []);

  const refetchEventos = useCallback(async (conversationId: string) => {
    const res = await fetch(`/api/conversations/${conversationId}/eventos`, {
      cache: "no-store",
    }).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { eventos: EventoHiloDto[] };
    if (selectedIdRef.current !== conversationId) return;
    setEventos((prev) =>
      prev.length === data.eventos.length &&
      prev[prev.length - 1]?.id === data.eventos[data.eventos.length - 1]?.id
        ? prev
        : data.eventos
    );
  }, []);

  useEffect(() => {
    void refetchConversations();
  }, [refetchConversations]);

  const select = useCallback(
    (id: string) => {
      setSelectedId(id);
      setMessages([]);
      setNotas([]);
      setEventos([]);
      setReplyTo(null);
      void refetchMessages(id);
      void refetchNotas(id);
      void refetchEventos(id);
      void fetch(`/api/conversations/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ markRead: true }),
      });
    },
    [refetchMessages, refetchNotas, refetchEventos]
  );

  // 079 — Mensaje al que saltar, elegido en el buscador de la Bandeja.
  const [salto, setSalto] = useState<{ conversationId: string; messageId: string; nonce: number } | null>(null);
  const abrirMensaje = useCallback(
    (r: { conversationId: string; messageId: string }) => {
      setSalto({ conversationId: r.conversationId, messageId: r.messageId, nonce: Date.now() });
      if (selectedIdRef.current !== r.conversationId) select(r.conversationId);
    },
    [select]
  );
  const elegirConversacion = useCallback(
    (id: string) => {
      setSalto(null);
      select(id);
    },
    [select]
  );

  /** 026 — Saca una conversación eliminada de todo lo que esta pestaña recuerda. */
  const quitarConversacion = useCallback((id: string) => {
    setConversations((prev) => prev?.filter((c) => c.id !== id) ?? prev);
    setPending((prev) => prev.filter((p) => p.conversationId !== id));
    if (selectedIdRef.current === id) {
      setSelectedId(null);
      setMessages([]);
      setNotas([]);
      setEventos([]);
      setReplyTo(null);
    }
  }, []);

  // Enlace directo desde Contactos/Pipeline: /inbox?contact=<id>
  const searchParams = useSearchParams();
  const contactParam = searchParams.get("contact");
  // 056 — Al tocar un aviso del sistema: /inbox?conversation=<id>. Se aplica
  // una vez por aviso; si no, cada refresco de la lista volvería a saltar ahí.
  const conversationParam = searchParams.get("conversation");
  const [pedida, setPedida] = useState<string | null>(null);
  useEffect(() => setPedida(conversationParam), [conversationParam]);
  useEffect(() => {
    const alPedir = (e: Event) => setPedida((e as CustomEvent<string>).detail);
    window.addEventListener(EVENTO_ABRIR_CONVERSACION, alPedir);
    return () => window.removeEventListener(EVENTO_ABRIR_CONVERSACION, alPedir);
  }, []);
  useEffect(() => {
    if (!pedida || !conversations?.some((c) => c.id === pedida)) return;
    setPedida(null);
    if (selectedIdRef.current !== pedida) select(pedida);
  }, [pedida, conversations, select]);
  useEffect(() => {
    if (!contactParam || selectedIdRef.current) return;
    const match = conversations?.find((c) => c.contact.id === contactParam);
    if (match) select(match.id);
  }, [contactParam, conversations, select]);

  // Si un proxy/CDN (como Cloudflare) retiene en búfer el cuerpo de SSE,
  // `onConnected` nunca llega aunque el socket esté abierto. En ese caso
  // activamos sincronización ligera cada 2.5 s mientras la pestaña esté visible.
  const sseVivoRef = useRef(false);

  useEffect(() => {
    const refrescar = () => {
      if (document.visibilityState !== "visible") return;
      void refetchJunta();
      if (selectedIdRef.current) {
        void refetchEventos(selectedIdRef.current);
        void refetchMessages(selectedIdRef.current);
      }
    };
    const intervalo = window.setInterval(() => {
      if (!sseVivoRef.current) refrescar();
    }, 2500);
    window.addEventListener("focus", refrescar);
    document.addEventListener("visibilitychange", refrescar);
    return () => {
      window.clearInterval(intervalo);
      window.removeEventListener("focus", refrescar);
      document.removeEventListener("visibilitychange", refrescar);
    };
  }, [refetchJunta, refetchEventos, refetchMessages]);

  useEvents({
    onConnected: () => {
      sseVivoRef.current = true;
    },
    // 050 — Se relee la lista: `puedeBorrar` depende de quién mira.
    onNoteNew: ({ conversationId }) => {
      if (selectedIdRef.current === conversationId) void refetchNotas(conversationId);
    },
    onNoteDeleted: ({ conversationId, noteId }) => {
      if (selectedIdRef.current === conversationId) {
        setNotas((prev) => prev.filter((n) => n.id !== noteId));
      }
    },
    onMessageNew: ({ conversationId, message }) => {
      if (selectedIdRef.current === conversationId) {
        const m = message as MessageDto;
        setMessages((prev) =>
          prev.some((x) => x.id === m.id) ? prev : [...prev, m]
        );
        void fetch(`/api/conversations/${conversationId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ markRead: true }),
        });
      }
      void refetchJunta();
      // Un entrante nuevo puede crear/mover el lead: refresca el panel.
      setDetailRev((v) => v + 1);
    },
    // 072 — Una reacción nueva (del cliente o de alguien del equipo).
    onReactionUpdated: ({ conversationId, messageId, reactions }) => {
      if (selectedIdRef.current !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, reactions: reactions as ReaccionDto[] } : m
        )
      );
    },
    // 074 — El cliente (o el negocio desde el teléfono) editó un mensaje.
    onMessageUpdated: ({ conversationId, messageId, text, caption, editedAt, originalText }) => {
      void refetchJunta(); // la vista previa de la lista puede ser ese mensaje
      if (selectedIdRef.current !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                text,
                media: caption !== null && m.media ? { ...m.media, caption } : m.media,
                editedAt,
                originalText,
              }
            : m
        )
      );
    },
    onMessageMedia: ({ conversationId, messageId, media }) => {
      if (selectedIdRef.current !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, media: media as MessageDto["media"] } : m
        )
      );
    },
    onMessageStatus: ({ conversationId, messageId, status, error }) => {
      if (selectedIdRef.current !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                status: status as MessageDto["status"],
                error: error ?? null,
              }
            : m
        )
      );
    },
    onConversationUpdated: () => {
      sseVivoRef.current = true;
      void refetchJunta();
      // 054 — Cambió la etapa o la IA: el hilo pinta el evento en vivo.
      if (selectedIdRef.current) void refetchEventos(selectedIdRef.current);
      // El agente movió de etapa o cambió el handoff: refresca el panel en vivo.
      setDetailRev((v) => v + 1);
    },
    onConversationDeleted: ({ conversationId }) => {
      // 026: la eliminó alguien del equipo (o esta misma pestaña). Se quita
      // ya, sin esperar al refetch, para que nadie le escriba a un hilo que
      // no existe.
      quitarConversacion(conversationId);
      void refetchJunta();
    },
    onReconnect: () => {
      // Catch-up tras reconexión (contrato sse.md): refetch completo.
      void refetchJunta();
      if (selectedIdRef.current) {
        void refetchMessages(selectedIdRef.current);
        void refetchEventos(selectedIdRef.current);
      }
      setDetailRev((v) => v + 1);
    },
  });

  const selected = conversations?.find((c) => c.id === selectedId) ?? null;

  /**
   * Hilo visible = lo confirmado + lo que aún viaja. El mensaje real puede
   * llegar por refetch o por SSE antes de que retiremos el provisional, así
   * que cada pendiente se empareja con UN mensaje real (no por texto suelto:
   * mandar "hola" dos veces seguidas no debe borrar la segunda burbuja).
   */
  // 072 — Reaccionar como equipo ("" la quita). Devuelve el motivo si falla.
  const reaccionar = useCallback(
    async (m: MessageDto, emoji: string): Promise<string | null> => {
      const res = await fetch(
        `/api/conversations/${m.conversationId}/messages/${m.id}/reaction`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ emoji }),
        }
      ).catch(() => null);
      if (!res) return "Sin conexión con el servidor";
      const data = (await res.json().catch(() => null)) as {
        reactions?: ReaccionDto[];
        error?: { message?: string };
      } | null;
      if (!res.ok) return data?.error?.message ?? "No se pudo enviar la reacción";
      setMessages((prev) =>
        prev.map((x) => (x.id === m.id ? { ...x, reactions: data?.reactions ?? [] } : x))
      );
      return null;
    },
    []
  );

  const thread = useMemo(() => {
    const propios = pending.filter((p) => p.conversationId === selectedId);
    if (propios.length === 0) return messages;
    const emparejados = new Set<string>();
    const visibles = propios.filter((p) => {
      const real = messages.find(
        (m) =>
          !emparejados.has(m.id) &&
          m.direction === "out" &&
          m.text === p.text &&
          Date.parse(m.createdAt) >= Date.parse(p.createdAt) - 60_000
      );
      if (real) emparejados.add(real.id);
      return !real;
    });
    if (visibles.length === 0) return messages;
    return [
      ...messages,
      ...visibles.map<MessageDto>((p) => ({
        id: p.id,
        conversationId: p.conversationId,
        direction: "out",
        type: "text",
        text: p.text,
        status: "pending",
        error: null,
        aiGenerated: false,
        origin: "operator",
        // 081 — El mensaje optimista aún no tiene firma; llega con el real.
        sentByName: null,
        media: null,
        quotable: false,
        replyTo: p.replyTo,
        createdAt: p.createdAt,
      })),
    ];
  }, [messages, pending, selectedId]);

  /**
   * El compositor NO espera a que esto termine: limpia su campo al instante y
   * aquí se pinta la burbuja "enviando". Si el envío falla, la burbuja se
   * retira y el error vuelve al compositor, que devuelve el texto — un mensaje
   * jamás se pierde en silencio.
   */
  const sendText = useCallback(
    async (text: string, cita: MessageDto | null = null): Promise<string | null> => {
      const conversationId = selectedIdRef.current;
      if (!conversationId) return "Sin conversación seleccionada";

      const tmpId = `tmp_${++tmpSeq.current}`;
      setPending((prev) => [
        ...prev,
        {
          id: tmpId,
          conversationId,
          text,
          replyTo: cita ? citaDe(cita) : null,
          createdAt: new Date().toISOString(),
        },
      ]);
      const drop = () => setPending((prev) => prev.filter((p) => p.id !== tmpId));

      const run = async (): Promise<string | null> => {
        const res = await fetch(`/api/conversations/${conversationId}/messages`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            cita ? { text, replyToMessageId: cita.id } : { text }
          ),
        }).catch(() => null);
        if (!res) {
          drop();
          return "Sin conexión con el servidor";
        }
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          drop();
          return data?.error?.message ?? "No se pudo enviar el mensaje";
        }
        // Primero traer el mensaje real, después quitar el provisional: al
        // revés, la burbuja parpadearía.
        await refetchMessages(conversationId);
        drop();
        void refetchConversations();
        return null;
      };

      const queued = sendQueue.current.then(run, run);
      sendQueue.current = queued.catch(() => null);
      return queued;
    },
    [refetchMessages, refetchConversations]
  );

  const patchConversation = useCallback(
    async (patch: {
      aiEnabled?: boolean;
      reactivate?: boolean;
      pauseFor?: "1h" | "manana" | "indefinida";
    }) => {
      if (!selectedIdRef.current) return;
      await fetch(`/api/conversations/${selectedIdRef.current}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      }).catch(() => null);
      void refetchConversations();
    },
    [refetchConversations]
  );

  const toggleCerrarChat = useCallback(async () => {
    const id = selectedIdRef.current;
    const current = conversations?.find((c) => c.id === id);
    if (!id || !current || cambiandoCierre) return;
    setCambiandoCierre(true);
    const res = await fetch(`/api/conversations/${id}/status`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ closed: !current.closedAt }),
    }).catch(() => null);
    setCambiandoCierre(false);
    if (res?.ok) {
      void refetchConversations();
      void refetchEventos(id);
      setDetailRev((v) => v + 1);
    }
  }, [conversations, cambiandoCierre, refetchConversations, refetchEventos]);

  const conteosVista = useMemo(() => {
    const lista = conversations ?? [];
    return {
      all: lista.length,
      fila: lista.filter(esDeFila).length,
      mias: lista.filter((c) => esMia(c, currentUserId)).length,
      cerradas: lista.filter(estaCerrada).length,
    } satisfies Record<VistaBandeja, number>;
  }, [conversations, currentUserId]);

  /** 026 — Devuelve el mensaje de error, o null si la conversación ya no existe. */
  const deleteConversation = useCallback(
    async (alsoContact: boolean): Promise<string | null> => {
      const id = selectedIdRef.current;
      if (!id) return "Sin conversación seleccionada";
      const res = await fetch(
        `/api/conversations/${id}${alsoContact ? "?contacto=1" : ""}`,
        { method: "DELETE" }
      ).catch(() => null);
      if (!res) return "Sin conexión con el servidor";
      // 404 = otra persona la eliminó primero: para quien lo pidió, ya está.
      if (!res.ok && res.status !== 404) {
        const data = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        return data?.error?.message ?? "No se pudo eliminar la conversación";
      }
      quitarConversacion(id);
      void refetchConversations();
      return null;
    },
    [quitarConversacion, refetchConversations]
  );

  return (
    // 061 · D3 — En escritorio, la lista, el hilo y el panel son tarjetas
    // separadas sobre el marco.
    <div className="flex h-full lg:gap-[var(--hueco)]">
      {/* Barra lateral de listas de la Bandeja (escritorio) */}
      <aside
        aria-label="Listas de la bandeja"
        className="hidden w-[196px] shrink-0 flex-col bg-background p-2.5 lg:flex lg:tarjeta"
      >
        <p className="kicker px-2.5 pb-2 pt-1 text-[11px] text-text-3">
          Listas
        </p>
        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label="Qué conversaciones ver"
          className="space-y-1"
        >
          {VISTAS_BANDEJA.map((v) => {
            const activo = vista === v.id;
            const count = conteosVista[v.id];
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={activo}
                onClick={() => setVista(v.id)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  activo
                    ? "bg-brand-tint font-semibold text-brand-text"
                    : "font-medium text-text-2 hover:bg-subtle hover:text-foreground"
                )}
              >
                <span className="text-[15px] leading-none" aria-hidden="true">
                  {v.emoji}
                </span>
                <span className="min-w-0 flex-1 truncate">{v.label}</span>
                <span
                  data-pestana-count={v.id}
                  className={cn(
                    "shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[11px]",
                    activo
                      ? "bg-brand/15 font-semibold text-brand-text"
                      : "text-text-3"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Móvil: una columna a la vez. La lista cede la pantalla completa al
          hilo en cuanto hay conversación elegida (patrón maestro-detalle). */}
      <section
        className={cn(
          "w-full shrink-0 overflow-hidden md:w-[300px] md:border-r lg:w-[320px] lg:overflow-visible lg:border-r-0",
          selected && "max-md:hidden"
        )}
      >
        {fijar.error && (
          <p data-aviso-fijar role="status" className="border-b px-4 py-2.5 text-xs text-danger-text">
            {fijar.error}
          </p>
        )}
        <ConversationList
          conversations={conversations}
          channels={channels}
          currentUserId={currentUserId}
          filter={vista}
          onFilterChange={setVista}
          selectedId={selectedId}
          onSelect={elegirConversacion}
          onTogglePin={(c) => void fijar.toggle(c)}
          onSeeded={() => void refetchConversations()}
          onOpenMessage={abrirMensaje}
        />
      </section>

      <section
        className={cn(
          "flex min-w-0 flex-1 flex-col lg:gap-[var(--hueco)]",
          !selected && "max-md:hidden"
        )}
      >
        {selected ? (
          <>
            <header className="flex items-center justify-between gap-1 border-b bg-background px-2 py-2.5 md:px-4 lg:tarjeta lg:border-b-0 lg:px-5 lg:py-3">
              {/* Volver a la lista: en móvil el hilo ocupa toda la pantalla. */}
              <button
                onClick={() => setSelectedId(null)}
                aria-label="Volver a las conversaciones"
                className="shrink-0 rounded-md p-1.5 text-text-2 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={1.8} />
              </button>
              <div className="flex min-w-0 flex-1 items-center gap-3 p-1">
                <ContactAvatar
                  name={selected.contact.name}
                  seed={selected.contact.id}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="flex min-w-0 items-center gap-1.5 text-[15px] font-bold leading-tight tracking-tight lg:text-[18px] lg:font-semibold">
                    {multiChannel && <ChannelBadge channel={selected.channel} />}
                    <span className="truncate">{selected.contact.name}</span>
                  </p>
                  <p
                    className={cn(
                      "mt-0.5 font-mono text-[10.5px] tracking-[0.04em]",
                      selected.windowOpen
                        ? "font-medium text-success-text"
                        : selected.humanWindow?.open
                          ? "font-medium text-info-text"
                          : "text-text-3"
                    )}
                  >
                    {selected.windowOpen
                      ? "ventana abierta"
                      : selected.humanWindow?.open
                        ? // 024: pasadas 24 h en Instagram o Messenger solo
                          // contesta una persona. No se llama «atención
                          // humana»: eso ya es el traspaso, con la IA en pausa.
                          "ventana humana"
                        : selected.contact.phone
                        ? formatPhone(selected.contact.phone)
                        : // Instagram no tiene teléfono: decir "Sin teléfono"
                          // sería contestar una pregunta que nadie hizo.
                          CHANNEL_LABEL[selected.channel]}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={cambiandoCierre}
                onClick={() => void toggleCerrarChat()}
                aria-label={selected.closedAt ? "Reabrir chat" : "Cerrar chat"}
                title={
                  selected.closedAt
                    ? "Reabrir esta conversación"
                    : "Cerrar chat y quitar la asignación del asesor"
                }
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[12px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                  selected.closedAt
                    ? "border-brand bg-brand-tint text-brand-text hover:bg-brand/15"
                    : "border-border-strong bg-background text-text-2 hover:border-brand hover:bg-brand-tint hover:text-brand-text"
                )}
              >
                {selected.closedAt ? (
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                )}
                <span className="hidden sm:inline">
                  {selected.closedAt ? "Reabrir chat" : "Cerrar chat"}
                </span>
              </button>
              <PinHeaderButton
                pinned={Boolean(selected.pinnedAt)}
                onToggle={() => void fijar.toggle(selected)}
              />
              {!panelOpen && (
                <button
                  onClick={() => togglePanel(true)}
                  aria-label="Mostrar detalles"
                  className="shrink-0 rounded-full border border-border-strong p-1.5 text-text-3 transition-colors hover:border-text-3 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <PanelRight className="h-4 w-4" strokeWidth={1.7} />
                </button>
              )}
            </header>
            <Composer
              // 028: uno por conversación. Sin la llave, el borrador, el adjunto
              // elegido y el panel abierto pasaban a la siguiente conversación.
              // 043: el hilo va dentro (la zona donde se suelta una imagen es
              // la conversación entera), así que la llave también lo reinicia
              // a él: el aviso «Imagen reenviada a…» no pasa a otra.
              key={selected.id}
              conversation={selected}
              onSend={sendText}
              replyTo={replyTo?.conversationId === selected.id ? replyTo : null}
              onReplyChange={setReplyTo}
              draft={draft?.conversationId === selected.id ? draft : null}
              onSent={() => {
                if (selectedIdRef.current)
                  void refetchMessages(selectedIdRef.current);
                void refetchConversations();
              }}
              onNota={async (texto) => {
                const id = selected.id;
                const res = await fetch(`/api/conversations/${id}/notes`, {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ texto }),
                }).catch(() => null);
                if (!res?.ok) {
                  const d = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
                  return d?.error?.message ?? "No se pudo guardar la nota. Revisa la conexión.";
                }
                const { nota } = (await res.json()) as { nota: NotaDto };
                if (selectedIdRef.current === id) {
                  setNotas((prev) => (prev.some((n) => n.id === nota.id) ? prev : [...prev, nota]));
                }
                return null;
              }}
            >
              <MessageThread
                irA={salto?.conversationId === selected.id ? salto : null}
                messages={thread}
                notas={notas}
                eventos={eventos}
                onBorrarNota={async (n) => {
                  if (!window.confirm("¿Borrar esta nota interna?")) return;
                  const res = await fetch(`/api/conversations/${n.conversationId}/notes/${n.id}`, {
                    method: "DELETE",
                  }).catch(() => null);
                  if (res?.ok) setNotas((prev) => prev.filter((x) => x.id !== n.id));
                }}
                contactName={selected.contact.name}
                // 072: reaccionar donde el canal lo permite, con la ventana
                // estándar abierta (si no, los botones dicen por qué no).
                onReact={canalReacciona(selected.channel) ? reaccionar : undefined}
                reaccionBloqueada={selected.windowOpen ? null : MOTIVO_VENTANA_CERRADA}
                // 039: citar solo donde el canal lo permite y se puede escribir
                // texto libre (con la ventana cerrada solo salen plantillas).
                onReply={
                  selected.composer.quoteReply && selected.windowOpen
                    ? setReplyTo
                    : undefined
                }
                // 074: pedir en texto lo que no se puede mostrar; solo donde
                // se puede escribir texto libre (ventana abierta).
                onAskPlainText={
                  selected.windowOpen
                    ? () =>
                        setDraft({
                          conversationId: selected.id,
                          text: PEDIR_EN_TEXTO,
                          nonce: Date.now(),
                        })
                    : undefined
                }
                conversations={conversations ?? []}
                onForwarded={() => {
                  if (selectedIdRef.current) void refetchMessages(selectedIdRef.current);
                  void refetchConversations();
                }}
              />
            </Composer>
          </>
        ) : (
          <div className="thread-bg flex flex-1 flex-col items-center justify-center gap-2 bg-chat px-6 text-center lg:tarjeta">
            <p className="font-serif text-[24px] italic leading-tight text-text-2">
              Elige una conversación para ver el hilo
            </p>
            <p className="kicker">Bandeja · tiempo real</p>
          </div>
        )}
      </section>

      {/* Velo del cajón de detalles (solo donde no caben tres columnas). */}
      {panelOpen && selected && (
        <button
          aria-label="Cerrar los detalles"
          tabIndex={-1}
          onClick={() => togglePanel(false)}
          className="fixed inset-0 z-30 bg-overlay xl:hidden"
        />
      )}

      <section
        className={cn(
          "shrink-0 overflow-hidden border-l transition-[width] duration-200 xl:tarjeta xl:border-l-0",
          // Debajo de xl no hay ancho para una tercera columna: el panel se
          // vuelve un cajón que entra desde la derecha, encima del hilo.
          "max-xl:fixed max-xl:inset-y-0 max-xl:right-0 max-xl:z-40 max-xl:w-auto max-xl:bg-popover max-xl:transition-transform",
          panelOpen && selected
            ? "w-[320px] max-xl:translate-x-0 max-xl:shadow-pop"
            : "w-0 border-l-0 max-xl:translate-x-full xl:hidden"
        )}
      >
        {selected && (
          <div className="h-full w-[320px] max-xl:w-[min(320px,88vw)]">
            {/* 068: `key` por conversación. Sin ella, el estado local (notas,
                borrador de la ficha, confirmación de borrado) sobrevivía al
                cambio de chat, y guardar en ese instante escribía las notas
                del contacto anterior en el nuevo. */}
            <ContactPanel
              key={selected.id}
              conversation={selected}
              currentUserId={currentUserId}
              refreshKey={detailRev}
              onPatchConversation={patchConversation}
              onRefresh={() => {
                void refetchConversations();
                if (selectedIdRef.current)
                  void refetchEventos(selectedIdRef.current);
              }}
              onDeleteConversation={canDelete ? deleteConversation : undefined}
              onClose={() => togglePanel(false)}
            />
          </div>
        )}
      </section>
    </div>
  );
}
