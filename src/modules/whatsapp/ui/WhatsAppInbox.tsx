"use client";
import { useEffect, useId, useRef, useState } from "react";
import {
  Bot,
  Clock,
  MessageCircle,
  RotateCw,
  Search,
  Send,
  UserRound,
} from "lucide-react";
import AdminBadge from "@/components/admin/AdminBadge";
import AdminButton from "@/components/admin/AdminButton";
import AdminEmptyState from "@/components/admin/AdminEmptyState";
import AdminPagination from "@/components/admin/AdminPagination";
import { AdminLoading } from "@/components/admin/AdminFeedback";
import type { Initial } from "@/components/admin/initial-data";
import type { AdminConversationDetail } from "../../../../supabase/functions/_shared/whatsapp/contracts";
import {
  conversationsQuery,
  emptyConversationFilters,
  emptyConversationListing,
  formatChatDate,
  formatPhone,
  messageStatusLabels,
  stateLabels,
  type ConversationFilters,
  type ConversationListing,
} from "../domain/whatsapp-admin";
import { call } from "./call";

/** Chats the bot handed to a person, with reply and "give back" actions. */
export default function WhatsAppInbox({
  initial,
}: {
  initial?: Initial<ConversationListing>;
}) {
  const id = useId();
  const [filters, setFilters] = useState<ConversationFilters>(
    emptyConversationFilters
  );
  const [query, setQuery] = useState("");
  const [listing, setListing] = useState<ConversationListing>(
    initial?.data ?? emptyConversationListing
  );
  const [loading, setLoading] = useState(!initial?.data);
  const [error, setError] = useState(initial?.error ?? "");
  const [revision, setRevision] = useState(0);
  const seeded = useRef(initial?.data ? filters : null);
  const [selected, setSelected] = useState<AdminConversationDetail | null>(
    null
  );
  const [detailLoading, setDetailLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (seeded.current === filters && revision === 0) return;
    seeded.current = null;
    const controller = new AbortController();
    setLoading(true);
    call<ConversationListing>(conversationsQuery(filters), {
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        setListing(data);
        setError("");
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "No se pudo cargar.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filters, revision]);

  async function open(conversationId: string) {
    setDetailLoading(true);
    setNotice("");
    try {
      setSelected(
        await call<AdminConversationDetail>(
          "/admin/whatsapp/conversations/" + conversationId
        )
      );
      setDraft("");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "No se pudo abrir el chat.");
    } finally {
      setDetailLoading(false);
    }
  }

  async function act(action: "reply" | "release" | "take-over") {
    if (!selected) return;
    setBusy(true);
    setNotice("");
    try {
      const detail = await call<AdminConversationDetail>(
        `/admin/whatsapp/conversations/${selected.id}/${action}`,
        {
          method: "POST",
          body: JSON.stringify(
            action === "reply"
              ? { text: draft, version: selected.version }
              : { version: selected.version }
          ),
        }
      );
      setSelected(detail);
      if (action === "reply") setDraft("");
      setNotice(
        action === "reply"
          ? "Mensaje enviado."
          : action === "release"
            ? "El asistente vuelve a atender este chat."
            : "Tomaste la conversación; el asistente no responderá."
      );
      setRevision((r) => r + 1);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "No se pudo completar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5" aria-labelledby={id + "title"}>
      <h2 id={id + "title"} className="sr-only">
        Conversaciones
      </h2>
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Filtrar conversaciones"
      >
        {(["handoff", "all"] as const).map((filter) => (
          <button
            key={filter}
            type="button"
            aria-pressed={filters.filter === filter}
            disabled={loading}
            onClick={() => setFilters({ ...filters, filter, page: 1 })}
            className={`min-h-10 rounded-full border px-3.5 py-1.5 text-sm tabular-nums transition-colors disabled:opacity-60 ${
              filters.filter === filter
                ? "border-[var(--admin-primary)] bg-[var(--admin-primary)] text-white"
                : "border-[var(--admin-border)] bg-white hover:bg-[var(--admin-surface-muted)]"
            }`}
          >
            {filter === "handoff"
              ? `Requieren atención · ${listing.handoffs}`
              : "Todas"}
          </button>
        ))}
        <AdminButton
          type="button"
          className="ml-auto"
          icon={RotateCw}
          disabled={loading}
          onClick={() => setRevision((r) => r + 1)}
        >
          Actualizar
        </AdminButton>
      </div>
      <form
        className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters({ ...filters, q: query, page: 1 });
        }}
      >
        <label>
          Buscar por nombre o teléfono
          <input
            value={query}
            maxLength={60}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full"
          />
        </label>
        <AdminButton className="shop-button" icon={Search} disabled={loading}>
          Buscar
        </AdminButton>
      </form>
      {error && (
        <p role="alert" className="text-[var(--admin-danger-text)]">
          {error}
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div aria-busy={loading}>
          {loading && !listing.items.length ? (
            <AdminLoading label="Cargando conversaciones…" />
          ) : !listing.items.length ? (
            <AdminEmptyState icon={MessageCircle} title="Sin conversaciones">
              {filters.filter === "handoff"
                ? "Ningún chat espera a una persona."
                : "Aún no hay chats de WhatsApp."}
            </AdminEmptyState>
          ) : (
            <ul className="divide-y divide-[var(--admin-border)] rounded-lg border border-[var(--admin-border)] bg-white">
              {listing.items.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => open(c.id)}
                    aria-current={selected?.id === c.id ? "true" : undefined}
                    className={`w-full space-y-1 p-3 text-left hover:bg-[var(--admin-surface-muted)] ${
                      selected?.id === c.id
                        ? "bg-[var(--admin-surface-muted)]"
                        : ""
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium">
                        {c.profileName ?? formatPhone(c.waId)}
                      </span>
                      <span
                        className="text-xs text-[var(--admin-muted)]"
                        suppressHydrationWarning
                      >
                        {formatChatDate(c.lastActivityAt)}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      <AdminBadge
                        tone={c.state === "HANDOFF" ? "warning" : "neutral"}
                      >
                        {stateLabels[c.state] ?? c.state}
                      </AdminBadge>
                      {!c.windowOpen && (
                        <AdminBadge icon={Clock}>Ventana cerrada</AdminBadge>
                      )}
                      {c.optedOut && (
                        <AdminBadge tone="danger">Pidió baja</AdminBadge>
                      )}
                    </span>
                    {c.handoffReason && (
                      <span className="block text-sm">{c.handoffReason}</span>
                    )}
                    {c.lastMessage && (
                      <span className="block truncate text-sm text-[var(--admin-muted)]">
                        {c.lastMessage}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <AdminPagination
            label="Páginas de conversaciones"
            status={`Página ${listing.page} de ${listing.pages}`}
            prevDisabled={loading || listing.page <= 1}
            nextDisabled={loading || listing.page >= listing.pages}
            onPrev={() => setFilters({ ...filters, page: filters.page - 1 })}
            onNext={() => setFilters({ ...filters, page: filters.page + 1 })}
          />
        </div>
        <div className="space-y-4" aria-live="polite">
          {notice && <p role="status">{notice}</p>}
          {detailLoading ? (
            <AdminLoading label="Abriendo chat…" />
          ) : !selected ? (
            <AdminEmptyState
              icon={MessageCircle}
              title="Elige una conversación"
            >
              Aquí verás el historial y podrás responder.
            </AdminEmptyState>
          ) : (
            <article className="space-y-4 rounded-lg border border-[var(--admin-border)] bg-white p-4">
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-xl">
                    {selected.profileName ?? "Cliente"}
                  </h3>
                  <p className="text-[var(--admin-muted)]">
                    {formatPhone(selected.waId)} · {selected.channelLabel}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selected.state === "HANDOFF" ? (
                    <AdminButton
                      type="button"
                      icon={Bot}
                      disabled={busy}
                      onClick={() => act("release")}
                    >
                      Devolver al asistente
                    </AdminButton>
                  ) : (
                    <AdminButton
                      type="button"
                      icon={UserRound}
                      disabled={busy}
                      onClick={() => act("take-over")}
                    >
                      Tomar conversación
                    </AdminButton>
                  )}
                </div>
              </header>
              <ol className="max-h-[28rem] space-y-2 overflow-y-auto">
                {selected.messages.map((m) => (
                  <li
                    key={m.id}
                    className={`max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-line ${
                      m.direction === "IN"
                        ? "bg-[var(--admin-surface-muted)]"
                        : "ml-auto bg-[#dcf8c6]"
                    }`}
                  >
                    <p>{m.text}</p>
                    <p
                      className="mt-1 text-xs text-[var(--admin-muted)]"
                      suppressHydrationWarning
                    >
                      {m.direction === "OUT" &&
                        (m.fromOperator ? "Equipo · " : "Asistente · ")}
                      {formatChatDate(m.sentAt)}
                      {m.direction === "OUT" &&
                        " · " + (messageStatusLabels[m.status] ?? m.status)}
                      {m.error && " · " + m.error}
                    </p>
                  </li>
                ))}
              </ol>
              {selected.optedOut ? (
                <p className="text-[var(--admin-muted)]">
                  El cliente pidió no recibir mensajes.
                </p>
              ) : !selected.windowOpen ? (
                <p className="text-[var(--admin-muted)]">
                  Pasaron más de 24 horas desde su último mensaje. WhatsApp solo
                  permite responder con plantillas aprobadas; espera a que el
                  cliente escriba de nuevo.
                </p>
              ) : (
                <form
                  className="space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (draft.trim()) act("reply");
                  }}
                >
                  <label>
                    Responder
                    <textarea
                      value={draft}
                      maxLength={4096}
                      rows={3}
                      onChange={(e) => setDraft(e.target.value)}
                      className="w-full"
                    />
                  </label>
                  <p className="text-xs text-[var(--admin-muted)]">
                    Al responder, el asistente deja de contestar este chat hasta
                    que lo devuelvas.
                  </p>
                  <AdminButton
                    className="shop-button"
                    icon={Send}
                    pending={busy}
                    disabled={busy || !draft.trim()}
                  >
                    Enviar
                  </AdminButton>
                </form>
              )}
            </article>
          )}
        </div>
      </div>
    </section>
  );
}
