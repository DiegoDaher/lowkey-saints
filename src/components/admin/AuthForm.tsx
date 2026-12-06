"use client";
import AdminButton from "./AdminButton";
import { useActionState } from "react";
import Link from "next/link";
import { login, requestRecovery, resetPassword } from "@/server/auth/actions";

export default function AuthForm({
  mode,
  invitation = false,
}: {
  mode: "login" | "recover" | "reset";
  /** ADM-06: the invitee just confirmed the email and picks a first password. */
  invitation?: boolean;
}) {
  const action =
    mode === "login"
      ? login
      : mode === "recover"
        ? requestRecovery
        : resetPassword;
  const [state, formAction, pending] = useActionState(action, {});
  const title =
    mode === "login"
      ? "Acceso al equipo"
      : mode === "recover"
        ? "Recuperar contraseña"
        : invitation
          ? "Crea tu contraseña"
          : "Nueva contraseña";
  return (
    <main className="admin-form admin-auth">
      <header className="admin-auth__header">
        <span className="admin-eyebrow">PANEL DE ADMINISTRACIÓN</span>
        <h1>{title}</h1>
        {mode === "recover" && (
          <p>Te enviaremos un enlace a tu correo para crear una nueva.</p>
        )}
      </header>
      {invitation && (
        <p role="status">
          Tu correo quedó confirmado y tu cuenta del equipo está activa. Elige
          una contraseña de 12 a 128 caracteres para entrar.
        </p>
      )}
      <form action={formAction} className="admin-auth__form">
        {mode !== "reset" && (
          <label>
            Correo
            <input
              name="email"
              type="email"
              autoComplete="username"
              maxLength={254}
              required
            />
          </label>
        )}
        {mode !== "recover" && (
          <label>
            Contraseña
            <input
              name="password"
              type="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              minLength={mode === "reset" ? 12 : undefined}
              maxLength={mode === "reset" ? 128 : 1024}
              required
            />
          </label>
        )}
        {mode === "login" && (
          <Link className="admin-auth__forgot" href="/140210/recuperar">
            Olvidé mi contraseña
          </Link>
        )}
        {mode === "reset" && (
          <label>
            Confirmar contraseña
            <input
              name="confirmation"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
            />
          </label>
        )}
        {state.error && <p role="alert">{state.error}</p>}
        {state.message && <p role="status">{state.message}</p>}
        <AdminButton
          disabled={pending}
          aria-busy={pending}
          className="shop-button admin-auth__submit"
        >
          {pending
            ? "Procesando…"
            : mode === "login"
              ? "Entrar"
              : mode === "recover"
                ? "Enviar instrucciones"
                : "Guardar contraseña"}
        </AdminButton>
      </form>
      {mode !== "login" && (
        <Link
          className="admin-auth__back"
          href={mode === "reset" ? "/140210/recuperar" : "/140210/login"}
        >
          {mode === "reset" ? "Solicitar otro enlace" : "Volver al acceso"}
        </Link>
      )}
    </main>
  );
}
