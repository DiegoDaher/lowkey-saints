"use client";
import { useCategories } from "./useCategories";
import { AdminLoading } from "./AdminFeedback";
import AdminButton from "./AdminButton";
import AdminBadge from "./AdminBadge";
import AdminEmptyState from "./AdminEmptyState";
import AdminPagination from "./AdminPagination";
import { useConfirm } from "./ConfirmDialog";
import {
  Archive,
  ArchiveRestore,
  Layers,
  PackageSearch,
  Pencil,
  Plus,
  RotateCw,
  Save,
  Search,
  Sparkles,
  Undo2,
} from "lucide-react";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { supabaseBrowser } from "@/lib/supabase-browser";
import {
  saveProduct,
  setProductArchived,
  updateStock,
} from "@/modules/inventory/application/actions";
import {
  parseStockDraft,
  type StockDraft,
} from "@/modules/inventory/domain/stock-draft";
import type {
  CatalogProduct,
  ProductProposal,
} from "../../../supabase/functions/_shared/contracts";
import dynamic from "next/dynamic";
import AdminModal from "./AdminModal";
import Spinner from "@/components/ui/Spinner";
function EditorLoading() {
  return (
    <AdminModal title="Abriendo editor…" dirty={false} busy onClose={() => {}}>
      <Spinner label="Cargando editor…" />
    </AdminModal>
  );
}
const ProductEditor = dynamic(() => import("./ProductEditor"), {
  loading: EditorLoading,
});
const ProductAssistant = dynamic(() => import("./ProductAssistant"), {
  loading: EditorLoading,
});
/** Needs GEMINI_API_KEY and AI_PRODUCT_MODEL in the Edge Function. */
const assistantEnabled = process.env.NEXT_PUBLIC_PRODUCT_ASSISTANT === "true";
import InventoryMatrix from "./InventoryMatrix";
import InventoryEditing from "./InventoryEditing";
import {
  defaultListFilters,
  listQuery,
  type Category,
  type Initial,
} from "./initial-data";
const VariantEditor = dynamic(() => import("./VariantEditor"), {
  loading: EditorLoading,
});

export type Listing = { items: CatalogProduct[]; total: number };
export default function CatalogWorkspace({
  mode,
  initialListing,
  initialCategories,
}: {
  mode: "productos" | "inventario";
  isAdmin: boolean;
  initialListing?: Initial<Listing>;
  initialCategories?: Initial<Category[]>;
}) {
  const [listing, setListing] = useState<Listing>(
    initialListing?.data ?? { items: [], total: 0 }
  );
  const { categories, categoriesError, retryCategories } =
    useCategories(initialCategories);
  const [filters, setFilters] = useState(defaultListFilters);
  const [draft, setDraft] = useState<StockDraft>({});
  const [editing, setEditing] = useState<string | null | undefined>();
  const [assisting, setAssisting] = useState(false);
  const [proposal, setProposal] = useState<ProductProposal>();
  /** Inventory cell with focus: shown as "Editando" in the sticky bar. */
  const [focused, setFocused] = useState<{
    productId: string;
    variantId: string;
  } | null>(null);
  const [variants, setVariants] = useState<string | null>(null);
  const editorTrigger = useRef<HTMLButtonElement | null>(null);
  const restoreEditorFocus = useRef(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!initialListing?.data);
  useEffect(() => {
    if (
      editing !== undefined ||
      assisting ||
      variants !== null ||
      loading ||
      !restoreEditorFocus.current
    )
      return;
    restoreEditorFocus.current = false;
    const frame = requestAnimationFrame(() => {
      if (editorTrigger.current?.isConnected)
        editorTrigger.current.focus({ preventScroll: true });
      else
        document
          .getElementById("catalog-heading")
          ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [editing, assisting, variants, loading]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [revision, setRevision] = useState(0);
  // The server already loaded the first page for the initial filters object;
  // any later setFilters creates a new object, so it always refetches.
  const seeded = useRef(initialListing?.data ? filters : null);
  const dialog = useRef<HTMLDialogElement>(null);
  const bypass = useRef(false);
  const saving = useRef(false);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const confirm = useConfirm();
  const count = Object.keys(draft).length;

  const call = useCallback(
    async <T,>(path: string, options: RequestInit = {}): Promise<T> => {
      const {
        data: { session },
      } = await supabaseBrowser().auth.getSession();
      if (!session) {
        window.location.replace("/401");
        throw new Error("Inicia sesión");
      }
      try {
        return await api<T>(path, options, session.access_token);
      } catch (e) {
        if (e instanceof ApiError && [401, 403].includes(e.status))
          window.location.replace(
            e.status === 401 ? "/401" : "/140210/sin-acceso"
          );
        throw e;
      }
    },
    []
  );

  useEffect(() => {
    if (seeded.current === filters && revision === 0) return;
    seeded.current = null;
    const controller = new AbortController();
    void call<Listing>("/admin/products?" + listQuery(filters), {
      signal: controller.signal,
    })
      .then((products) => {
        if (controller.signal.aborted) return;
        setListing(products);
        setLoadFailed(false);
        setConflict(false);
        setLoading(false);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e.message);
          setListing({ items: [], total: 0 });
          setLoadFailed(true);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [call, filters, revision]);

  useEffect(() => {
    if (pending) dialog.current?.showModal();
    else dialog.current?.close();
  }, [pending]);

  useEffect(() => {
    if (!count) return;
    const unload = (event: BeforeUnloadEvent) => {
      if (!bypass.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const click = (event: MouseEvent) => {
      const anchor = (event.target as Element).closest(
        "a[href]"
      ) as HTMLAnchorElement | null;
      if (
        !anchor ||
        event.ctrlKey ||
        event.metaKey ||
        anchor.target === "_blank" ||
        bypass.current
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      setPending(() => () => {
        bypass.current = true;
        window.location.assign(anchor.href);
      });
    };
    const submit = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement;
      if (form.closest("[data-catalog-workspace]") || bypass.current) return;
      event.preventDefault();
      event.stopPropagation();
      const submitter = event.submitter;
      setPending(() => () => {
        bypass.current = true;
        form.requestSubmit(submitter);
      });
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    document.addEventListener("submit", submit, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", click, true);
      document.removeEventListener("submit", submit, true);
    };
  }, [count]);

  function guard(next: () => void) {
    if (count) setPending(() => next);
    else next();
  }
  async function refresh() {
    setLoading(true);
    setRevision((v) => v + 1);
  }
  function failure(result: { status: number; message: string }) {
    setError(result.message);
    setConflict(result.status === 409);
    if ([401, 403].includes(result.status))
      window.location.replace(
        result.status === 401 ? "/401" : "/140210/sin-acceso"
      );
  }
  async function save() {
    if (saving.current) return false;
    saving.current = true;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const result = await updateStock({ changes: parseStockDraft(draft) });
      if (!result.ok) {
        failure(result);
        return false;
      }
      setDraft({});
      setFocused(null);
      setConflict(false);
      setMessage("Existencias guardadas");
      await refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar");
      return false;
    } finally {
      saving.current = false;
      setArchivingId(null);
      setBusy(false);
    }
  }
  const editorCall = useCallback(
    async <T,>(path: string, options: RequestInit = {}): Promise<T> => {
      if (
        /^\/admin\/products(?:\/[^/]+)?$/.test(path) &&
        ["POST", "PUT"].includes(options.method ?? "")
      ) {
        const productId =
          options.method === "PUT" ? path.split("/").at(-1)! : null;
        const result = await saveProduct(
          productId,
          JSON.parse(String(options.body))
        );
        if (!result.ok) throw new ApiError(result.status, result.message);
        return result.data as T;
      }
      return call<T>(path, options);
    },
    [call]
  );
  async function archive(product: CatalogProduct) {
    const ok = await confirm(
      product.isArchived
        ? {
            title: `¿Restaurar «${product.name}»?`,
            description:
              "Volverá a mostrarse en la tienda si tiene existencias.",
            confirmLabel: "Restaurar",
          }
        : {
            title: `¿Archivar «${product.name}»?`,
            description:
              "Dejará de mostrarse en la tienda. Se conservarán sus existencias y pedidos.",
            confirmLabel: "Archivar",
            tone: "danger",
          }
    );
    if (!ok) return;
    if (saving.current) return;
    saving.current = true;
    setArchivingId(product.id);
    setBusy(true);
    setError("");
    try {
      const result = await setProductArchived(product.id, {
        version: product.version,
        isArchived: !product.isArchived,
      });
      if (!result.ok) {
        failure(result);
        return;
      }
      setMessage(
        product.isArchived ? "Producto restaurado" : "Producto archivado"
      );
      await refresh();
    } catch {
      setError("No se pudo guardar. Intenta de nuevo.");
    } finally {
      saving.current = false;
      setArchivingId(null);
      setBusy(false);
    }
  }

  return (
    <main
      data-catalog-workspace
      className="admin-form mx-auto w-full max-w-7xl space-y-6 p-6 md:p-10"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1
          id="catalog-heading"
          tabIndex={-1}
          className="font-display text-4xl"
        >
          {mode === "productos" ? "Catálogo de productos" : "Inventario"}
        </h1>
        {mode === "productos" && (
          <div className="flex flex-wrap gap-3">
            {assistantEnabled && (
              <AdminButton
                icon={Sparkles}
                disabled={busy || loading}
                onClick={() =>
                  guard(() => {
                    setAssisting(true);
                    setEditing(undefined);
                    setVariants(null);
                  })
                }
                onClickCapture={(e) => {
                  editorTrigger.current = e.currentTarget;
                }}
              >
                Nuevo con IA
              </AdminButton>
            )}
            <AdminButton
              variant="primary"
              icon={Plus}
              disabled={busy || loading}
              onClick={() =>
                guard(() => {
                  setEditing(null);
                  setVariants(null);
                })
              }
              onClickCapture={(e) => {
                editorTrigger.current = e.currentTarget;
              }}
            >
              Nuevo producto
            </AdminButton>
          </div>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {categoriesError && (
        <div role="alert">
          No se pudieron cargar las categorías.{" "}
          <AdminButton type="button" icon={RotateCw} onClick={retryCategories}>
            Reintentar categorías
          </AdminButton>
        </div>
      )}
      <p role="status">{message}</p>
      {loadFailed && (
        <AdminButton icon={RotateCw} onClick={() => void refresh()}>
          Reintentar carga
        </AdminButton>
      )}
      {conflict && (
        <AdminButton
          icon={RotateCw}
          onClick={async () => {
            const ok = await confirm({
              title: "¿Recargar datos?",
              description: "Se descartarán los cambios pendientes.",
              confirmLabel: "Recargar",
              tone: "danger",
            });
            if (ok) {
              setDraft({});
              setFocused(null);
              setConflict(false);
              setError("");
              void refresh();
            }
          }}
        >
          Recargar datos
        </AdminButton>
      )}
      <form
        key={JSON.stringify(filters)}
        className="grid gap-3 md:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const next = {
            q: String(form.get("q")),
            category: String(form.get("category")),
            state: String(form.get("state")),
            page: 1,
          };
          guard(() => {
            setLoading(true);
            setFilters(next);
            setEditing(undefined);
            setVariants(null);
          });
        }}
      >
        <label>
          Buscar por nombre
          <input name="q" defaultValue={filters.q} maxLength={100} />
        </label>
        <label>
          Categoría
          <select name="category" defaultValue={filters.category}>
            <option value="">Todas</option>
            {categories.map((c) => (
              <option value={c.name} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Estado
          <select name="state" defaultValue={filters.state}>
            <option value="active">Activos</option>
            <option value="archived">Archivados</option>
            <option value="all">Todos</option>
          </select>
        </label>
        <AdminButton
          disabled={busy || loading}
          className="shop-button"
          icon={Search}
        >
          Aplicar filtros
        </AdminButton>
      </form>
      {loading && (
        <AdminLoading
          initial={!listing.items.length}
          label={
            listing.items.length
              ? "Actualizando catálogo…"
              : "Cargando catálogo…"
          }
        />
      )}
      {(!loading || listing.items.length > 0) && (
        <>
          {mode === "productos" ? (
            <>
              {assisting && (
                <ProductAssistant
                  call={call}
                  onProposal={(value) => {
                    setProposal(value);
                    setAssisting(false);
                    setEditing(null);
                  }}
                  onClose={() => {
                    restoreEditorFocus.current = true;
                    setAssisting(false);
                  }}
                />
              )}
              {editing !== undefined && (
                <ProductEditor
                  key={editing ?? "new"}
                  product={listing.items.find((p) => p.id === editing) ?? null}
                  proposal={editing === null ? proposal : undefined}
                  categories={categories}
                  call={editorCall}
                  onClose={(changed) => {
                    restoreEditorFocus.current = true;
                    setEditing(undefined);
                    setProposal(undefined);
                    if (changed) void refresh();
                  }}
                />
              )}
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      <th scope="col" className="text-left">
                        Producto
                      </th>
                      <th scope="col" className="text-right">
                        Precio MXN
                      </th>
                      <th scope="col" className="text-left">
                        Estado
                      </th>
                      <th scope="col" className="text-right">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {listing.items.map((p) => (
                      <tr key={p.id}>
                        <td className="p-3">
                          <div className="flex items-center gap-3">
                            {p.images[0] ? (
                              <Image
                                unoptimized
                                src={p.images[0].url}
                                alt={p.images[0].alt}
                                width={48}
                                height={60}
                                className="h-15 w-12 shrink-0 rounded-md object-cover"
                              />
                            ) : (
                              <span
                                aria-hidden="true"
                                className="h-15 w-12 shrink-0 rounded-md bg-[var(--admin-surface-muted)]"
                              />
                            )}
                            <span className="font-medium">{p.name}</span>
                          </div>
                        </td>
                        <td className="text-right tabular-nums">
                          ${p.salePrice}
                        </td>
                        <td>
                          {p.isArchived ? (
                            <AdminBadge tone="neutral" icon={Archive}>
                              Archivado
                            </AdminBadge>
                          ) : (
                            <AdminBadge tone="success">Activo</AdminBadge>
                          )}
                        </td>
                        <td className="text-right">
                          <div
                            className="admin-actions"
                            role="group"
                            aria-label={`Acciones para ${p.name}`}
                          >
                            <AdminButton
                              iconOnly
                              icon={Pencil}
                              aria-label={`Editar ${p.name}`}
                              disabled={busy || loading}
                              onClick={() =>
                                guard(() => {
                                  setEditing(p.id);
                                  setVariants(null);
                                })
                              }
                              onClickCapture={(e) => {
                                editorTrigger.current = e.currentTarget;
                              }}
                            />
                            <AdminButton
                              iconOnly
                              icon={Layers}
                              aria-label={`Variantes de ${p.name}`}
                              disabled={busy || loading}
                              onClick={() =>
                                guard(() => {
                                  setVariants(p.id);
                                  setEditing(undefined);
                                })
                              }
                              onClickCapture={(e) => {
                                editorTrigger.current = e.currentTarget;
                              }}
                            />
                            <AdminButton
                              iconOnly
                              icon={p.isArchived ? ArchiveRestore : Archive}
                              aria-label={`${p.isArchived ? "Restaurar" : "Archivar"} ${p.name}`}
                              disabled={busy || loading}
                              pending={busy && archivingId === p.id}
                              variant={p.isArchived ? "secondary" : "danger"}
                              onClick={() => guard(() => void archive(p))}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {listing.items
                .filter((p) => p.id === variants)
                .map((p) => (
                  <VariantEditor
                    key={p.id}
                    product={p}
                    call={call}
                    onClose={(changed) => {
                      restoreEditorFocus.current = true;
                      setVariants(null);
                      if (changed) void refresh();
                    }}
                  />
                ))}
            </>
          ) : (
            <>
              <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-[10px] border bg-white p-4 shadow-sm">
                <div className="mr-auto flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                  <InventoryEditing items={listing.items} focused={focused} />
                  <span className="tabular-nums">
                    {count} / 100 celdas modificadas
                  </span>
                </div>
                <AdminButton
                  icon={Undo2}
                  disabled={!count || busy || loading}
                  onClick={async () => {
                    const ok = await confirm({
                      title: "¿Descartar los cambios?",
                      description: `Se perderán ${count} ${count === 1 ? "celda modificada" : "celdas modificadas"}.`,
                      confirmLabel: "Descartar",
                      tone: "danger",
                    });
                    if (!ok) return;
                    setDraft({});
                    setFocused(null);
                    setError("");
                  }}
                >
                  Descartar
                </AdminButton>
                <AdminButton
                  icon={Save}
                  className="shop-button"
                  disabled={!count || busy || loading || conflict}
                  pending={busy}
                  onClick={() => void save()}
                >
                  Guardar cambios
                </AdminButton>
                {count >= 100 && (
                  <p className="basis-full">
                    Guarda este lote antes de editar otras celdas.
                  </p>
                )}
              </div>
              {listing.items.map((p) => (
                <InventoryMatrix
                  key={p.id}
                  product={p}
                  draft={draft}
                  disabled={busy || loading || loadFailed || conflict}
                  onFocusVariant={(product, variant) =>
                    setFocused({ productId: product.id, variantId: variant.id })
                  }
                  onChange={(v, value) => {
                    setMessage("");
                    setDraft((old) => {
                      const next = { ...old };
                      if (value !== "" && Number(value) === v.stock)
                        delete next[v.id];
                      else if (next[v.id] || Object.keys(next).length < 100)
                        next[v.id] = { id: v.id, version: v.version, value };
                      return next;
                    });
                  }}
                />
              ))}
            </>
          )}
          {!loadFailed && !listing.items.length && (
            <AdminEmptyState
              icon={PackageSearch}
              title="No hay productos para estos filtros."
            >
              Prueba con otra búsqueda, categoría o estado.
            </AdminEmptyState>
          )}
        </>
      )}
      <AdminPagination
        label="Paginación del catálogo"
        status={`Página ${filters.page} de ${Math.max(1, Math.ceil(listing.total / 24))}`}
        prevDisabled={filters.page === 1 || busy || loading}
        nextDisabled={filters.page * 24 >= listing.total || busy || loading}
        onPrev={() =>
          guard(() => {
            setLoading(true);
            setFilters((f) => ({ ...f, page: f.page - 1 }));
            setEditing(undefined);
            setVariants(null);
          })
        }
        onNext={() =>
          guard(() => {
            setLoading(true);
            setFilters((f) => ({ ...f, page: f.page + 1 }));
            setEditing(undefined);
            setVariants(null);
          })
        }
      />
      <dialog
        ref={dialog}
        className="admin-confirm"
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) setPending(null);
        }}
        aria-labelledby="pending-title"
      >
        <div className="admin-confirm__body">
          <div>
            <h2 id="pending-title" className="admin-confirm__title">
              Hay cambios sin guardar
            </h2>
            <p className="admin-confirm__text">
              Guarda o descarta las existencias modificadas antes de continuar.
            </p>
            {pending && error && (
              <p role="alert" className="mt-3">
                {error}
              </p>
            )}
          </div>
        </div>
        <div className="admin-confirm__actions">
          <AdminButton
            disabled={busy || loading}
            onClick={() => setPending(null)}
          >
            Cancelar
          </AdminButton>
          <AdminButton
            variant="danger"
            icon={Undo2}
            disabled={busy || loading}
            onClick={() => {
              setDraft({});
              setFocused(null);
              setConflict(false);
              setError("");
              const next = pending;
              setPending(null);
              next?.();
            }}
          >
            Descartar y continuar
          </AdminButton>
          <AdminButton
            variant="primary"
            icon={Save}
            disabled={busy || loading || loadFailed || conflict}
            onClick={async () => {
              if (await save()) {
                const next = pending;
                setPending(null);
                next?.();
              }
            }}
          >
            Guardar y continuar
          </AdminButton>
        </div>
      </dialog>
    </main>
  );
}
