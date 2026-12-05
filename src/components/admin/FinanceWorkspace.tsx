"use client";
import { useCategories } from "./useCategories";
import { AdminLoading } from "./AdminFeedback";
import AdminButton from "./AdminButton";
import AdminBadge, { type AdminBadgeTone } from "./AdminBadge";
import AdminEmptyState from "./AdminEmptyState";
import AdminPagination from "./AdminPagination";
import { useConfirm } from "./ConfirmDialog";
import {
  ArrowLeft,
  CircleDollarSign,
  CircleOff,
  Package,
  PackageSearch,
  Percent,
  RotateCw,
  Save,
  Search,
  TrendingDown,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { api, ApiError } from "@/lib/api";
import NumericInput from "./fields/NumericInput";
import { fieldLimits } from "../../../supabase/functions/_shared/contracts";
import { supabaseBrowser } from "@/lib/supabase-browser";
import {
  saveFinancialPrices,
  saveFinancialSettings,
} from "@/modules/inventory/application/actions";
import type {
  FinancialDashboard,
  FinancialRow,
} from "../../../supabase/functions/_shared/financial-contracts";
import {
  defaultListFilters,
  listQuery,
  type Category,
  type Initial,
} from "./initial-data";
const labels = {
  missing: "Sin costo",
  negative: "Pérdida",
  undefined: "Sin porcentaje (precio cero)",
  low: "Margen bajo",
  healthy: "Margen adecuado",
};
const tones: Record<keyof typeof labels, AdminBadgeTone> = {
  missing: "neutral",
  negative: "danger",
  undefined: "neutral",
  low: "warning",
  healthy: "success",
};
const alertIcons: Partial<Record<keyof typeof labels, LucideIcon>> = {
  missing: CircleOff,
  negative: TrendingDown,
  low: TriangleAlert,
};
const discardPrompt = {
  title: "Hay cambios sin guardar",
  description: "Los importes y el umbral que no guardaste se perderán.",
  confirmLabel: "Descartar cambios",
  cancelLabel: "Seguir editando",
  tone: "danger" as const,
};
const currency = (value: string | null) =>
  value === null
    ? "—"
    : new Intl.NumberFormat("es-MX", {
        style: "currency",
        currency: "MXN",
      }).format(Number(value));
export default function FinanceWorkspace({
  initialDashboard,
  initialCategories,
}: {
  initialDashboard?: Initial<FinancialDashboard>;
  initialCategories?: Initial<Category[]>;
}) {
  const [data, setData] = useState<FinancialDashboard | null>(
    initialDashboard?.data ?? null
  );
  const { categories, categoriesError, retryCategories } =
    useCategories(initialCategories);
  const [filters, setFilters] = useState(defaultListFilters);
  const [drafts, setDrafts] = useState<
    Record<string, { salePrice: string; costPrice: string; version: number }>
  >({});
  const thresholdVersion = useRef(0);
  const [threshold, setThreshold] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(!initialDashboard?.data);
  const [error, setError] = useState("");
  // Skips refetching the dashboard the server loaded for the initial filters.
  const seeded = useRef(initialDashboard?.data ? filters : null);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const [savingId, setSavingId] = useState<string | null>(null);
  const dirty = Object.keys(drafts).length > 0 || threshold !== null;
  const confirm = useConfirm();
  const bypass = useRef(false);
  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => {
      if (bypass.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    // The confirm dialog is asynchronous, so the navigation is always stopped
    // first and replayed once the user agrees to discard.
    const navigate = (e: MouseEvent) => {
      const anchor = (e.target as Element).closest(
        "a[href]"
      ) as HTMLAnchorElement | null;
      if (
        !anchor ||
        bypass.current ||
        e.ctrlKey ||
        e.metaKey ||
        anchor.target === "_blank"
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      void confirm(discardPrompt).then((ok) => {
        if (!ok) return;
        bypass.current = true;
        window.location.assign(anchor.href);
      });
    };
    const submit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if (form.closest("[data-finance-workspace]") || bypass.current) return;
      e.preventDefault();
      e.stopPropagation();
      const submitter = e.submitter;
      void confirm(discardPrompt).then((ok) => {
        if (!ok) return;
        bypass.current = true;
        form.requestSubmit(submitter);
      });
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", navigate, true);
    document.addEventListener("submit", submit, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", navigate, true);
      document.removeEventListener("submit", submit, true);
    };
  }, [dirty, confirm]);
  useEffect(() => {
    if (seeded.current === filters && revision === 0) return;
    seeded.current = null;
    const controller = new AbortController();
    async function load() {
      try {
        const { data: auth } = await supabaseBrowser().auth.getSession();
        if (!auth.session) throw new ApiError(401, "Inicia sesión de nuevo");
        const next = await api<FinancialDashboard>(
          "/admin/finances/dashboard?" + listQuery(filters),
          { signal: controller.signal },
          auth.session.access_token
        );
        if (!controller.signal.aborted) {
          setData(next);
          setError("");
        }
      } catch (e) {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && [401, 403].includes(e.status)) {
          setData(null);
          setDrafts({});
          setThreshold(null);
          window.location.replace(
            e.status === 401 ? "/401" : "/140210/sin-acceso"
          );
        }
        setError((e as Error).message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [filters, revision]);
  async function discard() {
    if (dirty && !(await confirm(discardPrompt))) return false;
    setDrafts({});
    setThreshold(null);
    return true;
  }
  async function changeFilters(next: typeof filters) {
    if (!(await discard())) return;
    setLoading(true);
    setMessage("");
    setFilters(next);
  }
  function edit(
    row: FinancialRow,
    field: "salePrice" | "costPrice",
    value: string
  ) {
    setDrafts((old) => ({
      ...old,
      [row.id]: {
        ...(old[row.id] ?? {
          salePrice: row.salePrice,
          costPrice: row.costPrice ?? "",
          version: row.version,
        }),
        [field]: value,
      },
    }));
  }
  function save(row: FinancialRow) {
    const draft = drafts[row.id];
    if (!draft) return;
    setSavingId(row.id);
    startTransition(async () => {
      setError("");
      setMessage("");
      try {
        const result = await saveFinancialPrices(row.id, draft);
        if (!result.ok) {
          setError(result.message);
          if ([401, 403].includes(result.status))
            window.location.replace(
              result.status === 401 ? "/401" : "/140210/sin-acceso"
            );
          return;
        }
        setDrafts((old) => {
          const next = { ...old };
          delete next[row.id];
          return next;
        });
        setMessage("Importes guardados. Actualizando indicadores…");
        setLoading(true);
        setRevision((v) => v + 1);
      } catch {
        setError("No se pudo guardar. Intenta de nuevo.");
      }
    });
  }
  return (
    <main
      data-finance-workspace
      className="admin-form mx-auto w-full max-w-7xl space-y-6 p-6 md:p-10"
    >
      <Link
        prefetch={false}
        href="/140210"
        className="inline-flex min-h-10 items-center gap-1.5 text-[var(--admin-muted)] hover:text-[var(--admin-ink)]"
      >
        <ArrowLeft aria-hidden="true" size={16} strokeWidth={1.75} />
        Administración
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl">Finanzas y márgenes</h1>
          <p className="mt-2 max-w-2xl text-[var(--admin-muted)]">
            Rentabilidad bruta por unidad del catálogo actual, en MXN. No
            incluye impuestos, comisiones ni ventas históricas.
          </p>
        </div>
        <AdminButton
          type="button"
          icon={RotateCw}
          disabled={pending || loading}
          onClick={async () => {
            if (await discard()) {
              setLoading(true);
              setRevision((v) => v + 1);
            }
          }}
        >
          Recargar datos
        </AdminButton>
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
      {message && <p role="status">{message}</p>}
      <fieldset disabled={pending || loading} className="flex flex-wrap gap-4">
        <legend>Filtrar productos</legend>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void changeFilters({ ...filters, q: String(f.get("q")), page: 1 });
          }}
        >
          <label>
            Buscar por nombre
            <input name="q" defaultValue={filters.q} maxLength={200} />
          </label>
          <AdminButton icon={Search}>Buscar</AdminButton>
        </form>
        <label>
          Categoría
          <select
            value={filters.category}
            onChange={(e) =>
              void changeFilters({
                ...filters,
                category: e.target.value,
                page: 1,
              })
            }
          >
            <option value="">Todas</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Estado
          <select
            value={filters.state}
            onChange={(e) =>
              void changeFilters({ ...filters, state: e.target.value, page: 1 })
            }
          >
            <option value="active">Activos</option>
            <option value="archived">Archivados</option>
            <option value="all">Todos</option>
          </select>
        </label>
      </fieldset>
      {loading && (
        <AdminLoading
          initial={!data}
          label={data ? "Actualizando indicadores…" : "Cargando indicadores…"}
        />
      )}
      {data && (
        <>
          <section
            aria-label="Indicadores financieros"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            {(
              [
                ["Productos", data.total, Package, ""],
                [
                  "Margen promedio",
                  data.kpis.averageMargin === null
                    ? "Sin datos"
                    : data.kpis.averageMargin + "%",
                  Percent,
                  "",
                ],
                [
                  "Margen bajo",
                  data.kpis.low,
                  TriangleAlert,
                  "text-[var(--admin-warning-text)]",
                ],
                [
                  "Con pérdida",
                  data.kpis.negative,
                  TrendingDown,
                  "text-[var(--admin-danger-text)]",
                ],
                ["Sin costo", data.kpis.missing, CircleDollarSign, ""],
              ] as const
            ).map(([label, value, Icon, accent]) => (
              <div key={label} className="admin-kpi">
                <span className={`admin-kpi__icon ${accent}`}>
                  <Icon aria-hidden="true" size={18} strokeWidth={1.75} />
                </span>
                <div>
                  <p className="admin-kpi__label">{label}</p>
                  <strong className="admin-kpi__value block">{value}</strong>
                </div>
              </div>
            ))}
          </section>
          <p>
            Promedio simple de {data.kpis.eligible} productos con costo y precio
            mayor a cero. Los indicadores incluyen todos los resultados del
            filtro, no solo esta página.
          </p>
          <form
            className="flex flex-wrap items-end gap-4 border p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (threshold === null) return;
              setSavingId("threshold");
              startTransition(async () => {
                setError("");
                try {
                  const result = await saveFinancialSettings({
                    version: thresholdVersion.current,
                    lowMarginThreshold: threshold,
                  });
                  if (!result.ok) {
                    setError(result.message);
                    if ([401, 403].includes(result.status))
                      window.location.replace(
                        result.status === 401 ? "/401" : "/140210/sin-acceso"
                      );
                    return;
                  }
                  setThreshold(null);
                  setMessage("Umbral guardado.");
                  setLoading(true);
                  setRevision((v) => v + 1);
                } catch {
                  setError("No se pudo guardar el umbral. Intenta de nuevo.");
                }
              });
            }}
          >
            <label>
              Umbral global de margen bajo (%)
              <NumericInput
                required
                intDigits={3}
                decimals={2}
                max={fieldLimits.thresholdMax}
                value={threshold ?? data.settings.lowMarginThreshold}
                disabled={pending || loading}
                onValueChange={(v) => {
                  if (threshold === null)
                    thresholdVersion.current = data.settings.version;
                  setThreshold(v);
                }}
              />
            </label>
            <AdminButton
              pending={pending && savingId === "threshold"}
              disabled={pending || loading || threshold === null}
              className="shop-button"
              icon={Save}
            >
              Guardar umbral
            </AdminButton>
            <p className="flex flex-wrap items-center gap-2 text-[var(--admin-muted)]">
              <AdminBadge tone="warning" icon={TriangleAlert}>
                Margen bajo
              </AdminBadge>
              inferior al umbral ·
              <AdminBadge tone="danger" icon={TrendingDown}>
                Pérdida
              </AdminBadge>
              precio menor al costo
            </p>
          </form>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="text-left">
                Utilidad unitaria por producto. Los márgenes corresponden a los
                importes guardados.
              </caption>
              <thead>
                <tr>
                  {[
                    "Producto",
                    "Precio de Venta (MXN)",
                    "Costo Interno Directo (MXN)",
                    "Utilidad unitaria",
                    "Margen",
                    "Alerta",
                    "Acciones",
                  ].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className={
                        h === "Acciones" ||
                        h === "Utilidad unitaria" ||
                        h === "Margen"
                          ? "p-3 text-right"
                          : "p-3"
                      }
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => (
                  <tr key={row.id} className="border-b">
                    <td className="p-3">
                      <span className="block font-medium">{row.name}</span>
                      <small className="block text-[var(--admin-muted)]">
                        {row.isArchived ? "Archivado" : "Activo"}
                      </small>
                    </td>
                    <td className="p-3">
                      <NumericInput
                        aria-label={"Precio de Venta de " + row.name}
                        form={"finance-" + row.id}
                        intDigits={fieldLimits.moneyIntDigits}
                        decimals={2}
                        required
                        disabled={pending || loading}
                        value={drafts[row.id]?.salePrice ?? row.salePrice}
                        onValueChange={(v) => edit(row, "salePrice", v)}
                      />
                    </td>
                    <td className="p-3">
                      <NumericInput
                        aria-label={"Costo Interno Directo de " + row.name}
                        form={"finance-" + row.id}
                        intDigits={fieldLimits.moneyIntDigits}
                        decimals={2}
                        required
                        placeholder="Sin costo"
                        disabled={pending || loading}
                        value={drafts[row.id]?.costPrice ?? row.costPrice ?? ""}
                        onValueChange={(v) => edit(row, "costPrice", v)}
                      />
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {currency(row.amount)}
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {row.percent === null ? "—" : row.percent + "%"}
                    </td>
                    <td className="p-3">
                      <AdminBadge
                        tone={tones[row.status]}
                        icon={alertIcons[row.status]}
                      >
                        {labels[row.status]}
                      </AdminBadge>
                    </td>
                    <td className="p-3 text-right">
                      <form
                        id={"finance-" + row.id}
                        onSubmit={(e) => {
                          e.preventDefault();
                          save(row);
                        }}
                      >
                        <AdminButton
                          iconOnly
                          icon={Save}
                          aria-label={`Guardar ${row.name}`}
                          pending={pending && savingId === row.id}
                          disabled={pending || loading || !drafts[row.id]}
                          variant="primary"
                        />
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.total && (
            <AdminEmptyState
              icon={PackageSearch}
              title="No hay productos para estos filtros."
            >
              Prueba con otra búsqueda, categoría o estado.
            </AdminEmptyState>
          )}
          <AdminPagination
            label="Paginación financiera"
            status={`Página ${filters.page} de ${Math.max(1, Math.ceil(data.total / 50))}`}
            prevDisabled={pending || loading || filters.page === 1}
            nextDisabled={pending || loading || filters.page * 50 >= data.total}
            onPrev={() =>
              void changeFilters({ ...filters, page: filters.page - 1 })
            }
            onNext={() =>
              void changeFilters({ ...filters, page: filters.page + 1 })
            }
          />
        </>
      )}
    </main>
  );
}
