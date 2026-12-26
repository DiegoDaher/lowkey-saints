"use client";
import { useEffect, useId, useState } from "react";
import { PlugZap, Plus, Save, Star, X } from "lucide-react";
import AdminBadge from "@/components/admin/AdminBadge";
import AdminButton from "@/components/admin/AdminButton";
import AdminEmptyState from "@/components/admin/AdminEmptyState";
import { useConfirm } from "@/components/admin/ConfirmDialog";
import type { Initial } from "@/components/admin/initial-data";
import type { AdminWhatsAppChannel } from "../../../../supabase/functions/_shared/whatsapp/contracts";
import { formatPhone, modeHelp, modeLabels } from "../domain/whatsapp-admin";
import { call } from "./call";

type Draft = {
  label: string;
  phoneNumberId: string;
  wabaId: string;
  displayPhone: string;
  mode: AdminWhatsAppChannel["mode"];
  isDefault: boolean;
  accessTokenSecret: string;
  graphApiVersion: string;
  storeName: string;
  greeting: string;
  handoffMessage: string;
  businessHours: string;
  handoffEmail: string;
};

const blank: Draft = {
  label: "",
  phoneNumberId: "",
  wabaId: "",
  displayPhone: "",
  mode: "SHADOW",
  isDefault: false,
  accessTokenSecret: "WHATSAPP_ACCESS_TOKEN",
  graphApiVersion: "v23.0",
  storeName: "Lowkey Saints",
  greeting:
    "¡Hola! Soy el asistente automático de la tienda. Puedo mostrarte el catálogo, apartar tus prendas y darte el link de pago.",
  handoffMessage:
    "Listo, una persona del equipo seguirá la conversación por aquí en cuanto esté disponible.",
  businessHours: "Lunes a sábado de 10:00 a 19:00",
  handoffEmail: "",
};

const toDraft = (c: AdminWhatsAppChannel): Draft => ({
  label: c.label,
  phoneNumberId: c.phoneNumberId,
  wabaId: c.wabaId ?? "",
  displayPhone: c.displayPhone,
  mode: c.mode,
  isDefault: c.isDefault,
  accessTokenSecret: c.accessTokenSecret,
  graphApiVersion: c.graphApiVersion,
  storeName: c.settings.storeName,
  greeting: c.settings.greeting,
  handoffMessage: c.settings.handoffMessage,
  businessHours: c.settings.businessHours,
  handoffEmail: c.settings.handoffEmail ?? "",
});

function payload(d: Draft) {
  return {
    label: d.label,
    phoneNumberId: d.phoneNumberId,
    wabaId: d.wabaId.trim() || null,
    displayPhone: d.displayPhone,
    mode: d.mode,
    isDefault: d.isDefault,
    accessTokenSecret: d.accessTokenSecret,
    graphApiVersion: d.graphApiVersion,
    settings: {
      storeName: d.storeName,
      greeting: d.greeting,
      handoffMessage: d.handoffMessage,
      businessHours: d.businessHours,
      ...(d.handoffEmail.trim() ? { handoffEmail: d.handoffEmail.trim() } : {}),
    },
  };
}

/**
 * The store's WhatsApp numbers. Switching numbers: add the new one in
 * "Prueba", check its replies, mark it as the store number, turn the old one off.
 */
export default function WhatsAppChannels({
  initial,
}: {
  initial?: Initial<AdminWhatsAppChannel[]>;
}) {
  const id = useId();
  const confirm = useConfirm();
  const [channels, setChannels] = useState(initial?.data ?? []);
  const [editing, setEditing] = useState<AdminWhatsAppChannel | "new" | null>(
    null
  );
  const [draft, setDraft] = useState<Draft>(blank);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  // The server-side first load failed: load from the browser instead.
  useEffect(() => {
    if (initial?.data) return;
    call<AdminWhatsAppChannel[]>("/admin/whatsapp/channels")
      .then(setChannels)
      .catch((e) =>
        setNotice(
          e instanceof Error ? e.message : "No se pudieron cargar los números."
        )
      );
  }, [initial?.data]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  async function reload() {
    setChannels(await call<AdminWhatsAppChannel[]>("/admin/whatsapp/channels"));
  }

  async function save() {
    if (
      draft.mode === "LIVE" &&
      (editing === "new" || editing?.mode !== "LIVE") &&
      !(await confirm({
        title: "¿Activar el asistente en este número?",
        description:
          "Responderá a los clientes de inmediato. Te recomendamos probarlo antes en modo Prueba.",
        confirmLabel: "Activar",
      }))
    )
      return;
    setBusy(true);
    setNotice("");
    try {
      if (editing === "new")
        await call("/admin/whatsapp/channels", {
          method: "POST",
          body: JSON.stringify(payload(draft)),
        });
      else if (editing)
        await call("/admin/whatsapp/channels/" + editing.id, {
          method: "PUT",
          body: JSON.stringify({ ...payload(draft), version: editing.version }),
        });
      await reload();
      setEditing(null);
      setNotice("Número guardado.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }

  async function test(channel: AdminWhatsAppChannel) {
    setBusy(true);
    setNotice("");
    try {
      const result = await call<{
        qualityRating: string | null;
        channel: AdminWhatsAppChannel;
      }>(`/admin/whatsapp/channels/${channel.id}/test`, { method: "POST" });
      await reload();
      setNotice(
        `Conexión correcta: ${formatPhone(result.channel.displayPhone)}${
          result.channel.verifiedName ? " · " + result.channel.verifiedName : ""
        }${result.qualityRating ? " · calidad " + result.qualityRating : ""}.`
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "La prueba falló.");
    } finally {
      setBusy(false);
    }
  }

  async function makeDefault(channel: AdminWhatsAppChannel) {
    if (
      !(await confirm({
        title: "¿Usar este número en la tienda?",
        description:
          "Los enlaces de WhatsApp de la tienda y de los pedidos usarán " +
          formatPhone(channel.displayPhone) +
          ".",
        confirmLabel: "Usar este número",
      }))
    )
      return;
    setBusy(true);
    try {
      await call("/admin/whatsapp/channels/" + channel.id, {
        method: "PUT",
        body: JSON.stringify({ isDefault: true, version: channel.version }),
      });
      await reload();
      setNotice("Número de la tienda actualizado.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "No se pudo actualizar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5" aria-labelledby={id + "title"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id + "title"} className="text-2xl">
          Números
        </h2>
        {!editing && (
          <AdminButton
            type="button"
            className="shop-button"
            icon={Plus}
            onClick={() => {
              setDraft({ ...blank, isDefault: channels.length === 0 });
              setEditing("new");
            }}
          >
            Agregar número
          </AdminButton>
        )}
      </div>
      <p className="text-[var(--admin-muted)]">
        Para cambiar de número: agrégalo en modo Prueba, revisa sus respuestas
        en Conversaciones, márcalo como número de la tienda y apaga el anterior.
        El token de Meta no se guarda aquí: vive en el secreto que indiques.
      </p>
      {notice && <p role="status">{notice}</p>}
      {editing ? (
        <form
          className="grid gap-4 rounded-lg border border-[var(--admin-border)] bg-white p-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label>
            Nombre interno
            <input
              value={draft.label}
              maxLength={60}
              required
              onChange={(e) => set("label", e.target.value)}
            />
          </label>
          <label>
            Número visible (con lada de país)
            <input
              value={draft.displayPhone}
              inputMode="tel"
              required
              placeholder="526181234567"
              onChange={(e) => set("displayPhone", e.target.value)}
            />
          </label>
          <label>
            Phone number ID (Meta)
            <input
              value={draft.phoneNumberId}
              inputMode="numeric"
              required
              onChange={(e) => set("phoneNumberId", e.target.value)}
            />
          </label>
          <label>
            WhatsApp Business Account ID (opcional)
            <input
              value={draft.wabaId}
              inputMode="numeric"
              onChange={(e) => set("wabaId", e.target.value)}
            />
          </label>
          <label>
            Modo
            <select
              value={draft.mode}
              onChange={(e) => set("mode", e.target.value as Draft["mode"])}
            >
              {(["SHADOW", "LIVE", "OFF"] as const).map((m) => (
                <option key={m} value={m}>
                  {modeLabels[m]}
                </option>
              ))}
            </select>
            <span className="text-xs text-[var(--admin-muted)]">
              {modeHelp[draft.mode]}
            </span>
          </label>
          <label className="flex items-center gap-2 self-center">
            <input
              type="checkbox"
              checked={draft.isDefault}
              onChange={(e) => set("isDefault", e.target.checked)}
            />
            Número de la tienda (enlaces wa.me y contacto)
          </label>
          <label>
            Nombre de la tienda en el menú
            <input
              value={draft.storeName}
              maxLength={40}
              required
              onChange={(e) => set("storeName", e.target.value)}
            />
          </label>
          <label>
            Horario de atención
            <input
              value={draft.businessHours}
              maxLength={200}
              onChange={(e) => set("businessHours", e.target.value)}
            />
          </label>
          <label className="md:col-span-2">
            Saludo (primer mensaje; avisa que es un asistente automático)
            <textarea
              value={draft.greeting}
              maxLength={600}
              rows={3}
              onChange={(e) => set("greeting", e.target.value)}
            />
          </label>
          <label className="md:col-span-2">
            Mensaje al pasar con una persona
            <textarea
              value={draft.handoffMessage}
              maxLength={600}
              rows={2}
              onChange={(e) => set("handoffMessage", e.target.value)}
            />
          </label>
          <label>
            Correo que recibe avisos de chats pendientes (opcional)
            <input
              type="email"
              value={draft.handoffEmail}
              maxLength={254}
              onChange={(e) => set("handoffEmail", e.target.value)}
            />
          </label>
          <details className="md:col-span-2">
            <summary>Opciones avanzadas</summary>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              <label>
                Secreto con el token
                <input
                  value={draft.accessTokenSecret}
                  onChange={(e) => set("accessTokenSecret", e.target.value)}
                />
                <span className="text-xs text-[var(--admin-muted)]">
                  Usa otro (WHATSAPP_ACCESS_TOKEN_2…) solo si el número es de
                  otra app de Meta.
                </span>
              </label>
              <label>
                Versión de Graph API
                <input
                  value={draft.graphApiVersion}
                  onChange={(e) => set("graphApiVersion", e.target.value)}
                />
              </label>
            </div>
          </details>
          <div className="flex flex-wrap gap-2 md:col-span-2">
            <AdminButton
              className="shop-button"
              icon={Save}
              pending={busy}
              disabled={busy}
            >
              Guardar
            </AdminButton>
            <AdminButton
              type="button"
              icon={X}
              disabled={busy}
              onClick={() => setEditing(null)}
            >
              Cancelar
            </AdminButton>
          </div>
        </form>
      ) : !channels.length ? (
        <AdminEmptyState icon={PlugZap} title="Sin números configurados">
          Mientras no agregues uno, la tienda usa WHATSAPP_PHONE y el asistente
          no responde.
        </AdminEmptyState>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {channels.map((c) => (
            <li
              key={c.id}
              className="space-y-3 rounded-lg border border-[var(--admin-border)] bg-white p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{c.label}</p>
                  <p className="text-[var(--admin-muted)]">
                    {formatPhone(c.displayPhone)}
                    {c.verifiedName ? " · " + c.verifiedName : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {c.isDefault && (
                    <AdminBadge tone="info" icon={Star}>
                      Número de la tienda
                    </AdminBadge>
                  )}
                  <AdminBadge
                    tone={
                      c.mode === "LIVE"
                        ? "success"
                        : c.mode === "SHADOW"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {modeLabels[c.mode]}
                  </AdminBadge>
                </div>
              </div>
              <p className="text-sm text-[var(--admin-muted)]">
                ID {c.phoneNumberId} · {c.accessTokenSecret}{" "}
                {c.tokenConfigured ? "" : "(secreto no configurado)"}
              </p>
              <div className="flex flex-wrap gap-2">
                <AdminButton
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    setDraft(toDraft(c));
                    setEditing(c);
                  }}
                >
                  Editar
                </AdminButton>
                <AdminButton
                  type="button"
                  size="sm"
                  icon={PlugZap}
                  disabled={busy || !c.tokenConfigured}
                  onClick={() => test(c)}
                >
                  Probar conexión
                </AdminButton>
                {!c.isDefault && (
                  <AdminButton
                    type="button"
                    size="sm"
                    icon={Star}
                    disabled={busy || c.mode === "OFF"}
                    onClick={() => makeDefault(c)}
                  >
                    Usar en la tienda
                  </AdminButton>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
