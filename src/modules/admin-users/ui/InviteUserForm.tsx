"use client";
import { useId, useState } from "react";
import { UserPlus } from "lucide-react";
import AdminButton from "@/components/admin/AdminButton";
import CharCounter from "@/components/admin/fields/CharCounter";
import { fieldLimits } from "../../../../supabase/functions/_shared/contracts";
import type { AdminRole } from "../../../../supabase/functions/_shared/admin-access";

/** ADM-06 · Invitation form: the account stays PENDING until it confirms. */
export default function InviteUserForm({
  pending,
  disabled,
  onInvite,
}: {
  pending: boolean;
  disabled: boolean;
  onInvite: (input: { email: string; role: AdminRole }) => Promise<boolean>;
}) {
  const id = useId();
  const [email, setEmail] = useState("");
  return (
    <section className="space-y-4" aria-labelledby={id + "title"}>
      <h2 id={id + "title"} className="text-2xl">
        Invitar usuario
      </h2>
      <p className="text-[var(--admin-muted)]">
        Recibirá un correo para confirmar su cuenta y crear su contraseña.
        Quedará <strong>Pendiente</strong> y sin acceso hasta que confirme.
      </p>
      <form
        className="grid items-end gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const role = new FormData(form).get("role") as AdminRole;
          if (await onInvite({ email, role })) {
            form.reset();
            setEmail("");
          }
        }}
      >
        <label>
          Correo
          <input
            name="email"
            type="email"
            value={email}
            maxLength={fieldLimits.email}
            aria-describedby={id + "count"}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="off"
          />
          <CharCounter
            id={id + "count"}
            length={email.length}
            max={fieldLimits.email}
          />
        </label>
        <label>
          Rol
          <select name="role" defaultValue="OPERATOR">
            <option>OPERATOR</option>
            <option>ADMIN</option>
          </select>
        </label>
        <AdminButton
          pending={pending}
          className="shop-button mb-0!"
          icon={UserPlus}
          disabled={disabled}
        >
          Invitar usuario
        </AdminButton>
      </form>
    </section>
  );
}
