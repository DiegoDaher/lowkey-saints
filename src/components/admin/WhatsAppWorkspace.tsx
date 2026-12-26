"use client";
import { useState } from "react";
import type { AdminRole } from "../../../supabase/functions/_shared/admin-access";
import type { AdminWhatsAppChannel } from "../../../supabase/functions/_shared/whatsapp/contracts";
import type { ConversationListing } from "@/modules/whatsapp/domain/whatsapp-admin";
import WhatsAppChannels from "@/modules/whatsapp/ui/WhatsAppChannels";
import WhatsAppInbox from "@/modules/whatsapp/ui/WhatsAppInbox";
import { AdminHeading } from "./AdminFeedback";
import type { Initial } from "./initial-data";

export default function WhatsAppWorkspace({
  role,
  initialConversations,
  initialChannels,
}: {
  role: AdminRole;
  initialConversations?: Initial<ConversationListing>;
  initialChannels?: Initial<AdminWhatsAppChannel[]>;
}) {
  const [tab, setTab] = useState<"inbox" | "numbers">("inbox");
  const tabs = [
    { key: "inbox" as const, label: "Conversaciones" },
    ...(role === "ADMIN"
      ? [{ key: "numbers" as const, label: "Números" }]
      : []),
  ];
  return (
    <main className="admin-form space-y-6">
      <AdminHeading title="WhatsApp">
        El asistente responde, muestra el catálogo y aparta pedidos. Aquí
        atiendes los chats que pasó a una persona
        {role === "ADMIN" ? " y configuras los números de la tienda" : ""}.
        Fechas en horario de Ciudad de México.
      </AdminHeading>
      {tabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Secciones de WhatsApp"
          className="flex gap-2"
        >
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`min-h-10 rounded-full border px-4 py-1.5 text-sm ${
                tab === t.key
                  ? "border-[var(--admin-primary)] bg-[var(--admin-primary)] text-white"
                  : "border-[var(--admin-border)] bg-white hover:bg-[var(--admin-surface-muted)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div hidden={tab !== "inbox"}>
        <WhatsAppInbox initial={initialConversations} />
      </div>
      {role === "ADMIN" && (
        <div hidden={tab !== "numbers"}>
          <WhatsAppChannels initial={initialChannels} />
        </div>
      )}
    </main>
  );
}
