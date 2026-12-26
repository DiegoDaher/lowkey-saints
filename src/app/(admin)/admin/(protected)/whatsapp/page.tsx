import { requireAdmin } from "@/server/auth/supabase";
import { loadInitial } from "@/server/admin/initial";
import WhatsAppWorkspace from "@/components/admin/WhatsAppWorkspace";
import {
  conversationsQuery,
  emptyConversationFilters,
  type ConversationListing,
} from "@/modules/whatsapp/domain/whatsapp-admin";
import type { AdminWhatsAppChannel } from "../../../../../../supabase/functions/_shared/whatsapp/contracts";

export default async function WhatsAppPage() {
  const profile = await requireAdmin("whatsapp:inbox");
  const [conversations, channels] = await Promise.all([
    loadInitial<ConversationListing>(
      conversationsQuery(emptyConversationFilters)
    ),
    profile.role === "ADMIN"
      ? loadInitial<AdminWhatsAppChannel[]>("/admin/whatsapp/channels")
      : undefined,
  ]);
  return (
    <WhatsAppWorkspace
      role={profile.role}
      initialConversations={conversations}
      initialChannels={channels}
    />
  );
}
