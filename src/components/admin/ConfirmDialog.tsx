"use client";
import { CircleAlert, TriangleAlert } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import AdminButton from "./AdminButton";

export type ConfirmOptions = {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
};

type Request = ConfirmOptions & { id: number; resolve: (ok: boolean) => void };
let nextId = 0;
type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

/**
 * Promise-based replacement for window.confirm. The dialog is a native
 * <dialog> shown with showModal(): the browser handles the focus trap, the
 * inert background and Escape (which counts as cancel).
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null);
  const active = useRef<Request | null>(null);
  const queue = useRef<Request[]>([]);

  const confirm = useCallback<Confirm>(
    (options) =>
      new Promise<boolean>((resolve) => {
        const next = { ...options, id: ++nextId, resolve };
        if (active.current) {
          queue.current.push(next);
          return;
        }
        active.current = next;
        setRequest(next);
      }),
    []
  );

  const settle = useCallback((ok: boolean) => {
    active.current?.resolve(ok);
    active.current = queue.current.shift() ?? null;
    setRequest(active.current);
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && (
        <ConfirmDialogView
          key={request.id}
          request={request}
          onSettle={settle}
        />
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (confirm) return confirm;
  // Outside the provider (isolated renders, tests) fall back to the browser.
  return async ({ title, description }) =>
    window.confirm(
      typeof description === "string" ? `${title}\n\n${description}` : title
    );
}

function ConfirmDialogView({
  request,
  onSettle,
}: {
  request: Request;
  onSettle: (ok: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descId = useId();
  const danger = request.tone === "danger";

  useEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement as HTMLElement | null;
    dialog.showModal();
    // Destructive actions start on Cancel so Enter never destroys by accident.
    (danger ? cancelRef : confirmRef).current?.focus();
    return () => {
      dialog.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [danger]);

  const Icon = danger ? TriangleAlert : CircleAlert;
  return (
    <dialog
      ref={ref}
      role="alertdialog"
      className="admin-confirm"
      aria-labelledby={titleId}
      aria-describedby={request.description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onSettle(false);
      }}
    >
      <div className="admin-confirm__body">
        <span
          className={`admin-confirm__icon ${danger ? "admin-confirm__icon--danger" : ""}`}
        >
          <Icon aria-hidden="true" size={20} strokeWidth={1.75} />
        </span>
        <div>
          <h2 id={titleId} className="admin-confirm__title">
            {request.title}
          </h2>
          {request.description && (
            <div id={descId} className="admin-confirm__text">
              {request.description}
            </div>
          )}
        </div>
      </div>
      <div className="admin-confirm__actions">
        <AdminButton
          ref={cancelRef}
          type="button"
          onClick={() => onSettle(false)}
        >
          {request.cancelLabel ?? "Cancelar"}
        </AdminButton>
        <AdminButton
          ref={confirmRef}
          type="button"
          variant={danger ? "danger" : "primary"}
          onClick={() => onSettle(true)}
        >
          {request.confirmLabel ?? "Confirmar"}
        </AdminButton>
      </div>
    </dialog>
  );
}
