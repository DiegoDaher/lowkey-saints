"use client";
import { useEffect, useId, useRef, useState } from "react";
import AdminModal from "./AdminModal";
import AdminButton from "./AdminButton";
import { RotateCw, Save, SaveAll, TriangleAlert, Undo2 } from "lucide-react";
import ProductMediaEditor, { type ProductPhoto } from "./ProductMediaEditor";
import ProductDetailsSection from "./ProductDetailsSection";
import ProductLookSection from "./ProductLookSection";
import ProductVariantsSection from "./ProductVariantsSection";
import {
  flattenVariants,
  proposalColors,
  type NewVariantColor,
} from "./new-variants";
import Spinner from "@/components/ui/Spinner";
import { ApiError } from "@/lib/api";
import { productColors } from "@/lib/catalog-product";
import {
  fieldLimits,
  productCreateInput,
  productInput,
  type CatalogProduct,
  type ProductProposal,
} from "../../../supabase/functions/_shared/contracts";
import { filterSlug } from "@/lib/input-filters";
import NumericInput from "./fields/NumericInput";
import CharCounter from "./fields/CharCounter";
import {
  productDraft,
  proposalDraft,
  productSections,
  fieldSection,
  type ProductDraft,
} from "./product-draft";
type Call = <T>(path: string, options?: RequestInit) => Promise<T>;
const measurementLabels: Record<string, string> = {
  size: "talla",
  chestCm: "pecho",
  waistCm: "cintura",
  hipCm: "cadera",
};
const variantLabels: Record<string, string> = {
  size: "talla",
  color: "color",
  colorHex: "tono",
  sku: "SKU",
  stock: "existencias",
};
/** En las medidas y variantes indica la fila y la columna, no solo el error. */
function issueMessage(
  path: PropertyKey[],
  message: string,
  variants: string[]
) {
  const [field, row, column] = path;
  if (field === "variants" && typeof row === "number") {
    const label = variantLabels[String(column)];
    return `${variants[row]}${label ? ` · ${label}` : ""}: ${message}`;
  }
  if (field !== "measurements" || typeof row !== "number") return message;
  const label = measurementLabels[String(column)];
  return `Talla ${row + 1}${label ? ` · ${label}` : ""}: ${message}`;
}
/** What the editor opens with: a saved product, a proposal or nothing. */
function opening(product: CatalogProduct | null, proposal?: ProductProposal) {
  if (product || !proposal)
    return {
      draft: productDraft(product),
      photos: (product?.images ?? []) as ProductPhoto[],
      colors: [] as NewVariantColor[],
    };
  const colors = proposalColors(proposal);
  const photos: ProductPhoto[] = proposal.images.map((im) => ({
    ...im,
    color: colors.find((c) => c.name === im.color)?.key ?? null,
  }));
  return { draft: proposalDraft(proposal, photos), photos, colors };
}
const snapshot = (draft: ProductDraft, colors: NewVariantColor[] = []) =>
  JSON.stringify([draft, colors]);
export default function ProductEditor({
  product,
  proposal,
  categories,
  call,
  onClose,
}: {
  product: CatalogProduct | null;
  /** Assistant's suggestion for a new product; nothing in it is saved yet. */
  proposal?: ProductProposal;
  categories: { id: string; name: string }[];
  call: Call;
  onClose: (changed: boolean) => void;
}) {
  const id = useId();
  const formId = id + "form";
  const productId = product?.id ?? null;
  const [record, setRecord] = useState(product);
  const [initial] = useState(() => opening(product, proposal));
  const [draft, setDraft] = useState<ProductDraft>(initial.draft);
  const [baseline, setBaseline] = useState(() =>
    snapshot(productDraft(product))
  );
  const [photos, setPhotos] = useState<ProductPhoto[]>(initial.photos);
  /** Only for a product that does not exist yet. */
  const [colors, setColors] = useState<NewVariantColor[]>(initial.colors);
  const [related, setRelated] = useState<CatalogProduct[]>([]);
  const [loading, setLoading] = useState(!!product);
  const [loadFailed, setLoadFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const detailId = productId ?? (revision ? record?.id : null);
  const [tab, setTab] = useState(0);
  const [visited, setVisited] = useState([true, false, false, false, false]);
  const [busy, setBusy] = useState(false);
  const [savingClose, setSavingClose] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [unresolved, setUnresolved] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const lock = useRef(false);
  const changed = useRef(false);
  const focusField = useRef<string | null>(null);
  const dirty = snapshot(draft, colors) !== baseline || unresolved;
  const sections = record ? productSections.slice(0, 4) : productSections;
  useEffect(() => {
    if (!detailId) return;
    const controller = new AbortController();
    void call<CatalogProduct>("/admin/products/" + detailId, {
      signal: controller.signal,
    })
      .then((p) => {
        if (controller.signal.aborted) return;
        const value = productDraft(p);
        setRecord(p);
        setDraft(value);
        setBaseline(snapshot(value));
        setPhotos(p.images);
        setRelated(p.complements?.map((c) => c.complementary) ?? []);
        setLoadFailed(false);
        setError("");
        setConflict(false);
        setUnresolved(false);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setLoadFailed(true);
          setError(e.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [detailId, call, revision]);
  useEffect(() => {
    if (!focusField.current) return;
    const field = document.getElementById(id + focusField.current);
    field?.focus();
    focusField.current = null;
  }, [errors, tab, id]);
  function update(patch: Partial<ProductDraft>) {
    setDraft((old) => ({ ...old, ...patch }));
    setNotice("");
  }
  function selectTab(next: number) {
    setTab(next);
    setVisited((old) => old.map((v, i) => v || i === next));
  }
  function fieldError(key: string) {
    return errors[key] ? (
      <small id={id + key + "error"} role="alert">
        {errors[key]}
      </small>
    ) : null;
  }
  function fieldProps(key: string, hint?: string) {
    const described = [errors[key] ? id + key + "error" : "", hint ?? ""]
      .filter(Boolean)
      .join(" ");
    return {
      id: id + key,
      "aria-invalid": !!errors[key],
      "aria-describedby": described || undefined,
    };
  }
  async function save(close: boolean) {
    if (lock.current || loading || loadFailed || uploading || unresolved)
      return;
    const created = record ? null : flattenVariants(draft.name, colors);
    const parsed = created
      ? productCreateInput.safeParse({
          ...draft,
          images: draft.images.map((im) => ({
            ...im,
            color: colors.find((c) => c.key === im.color)?.name ?? null,
          })),
          variants: created.variants,
        })
      : productInput.safeParse(draft);
    if (!parsed.success || created?.error) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error?.issues ?? []) {
        const field = String(issue.path[0]);
        next[field] ??= issueMessage(
          issue.path,
          issue.message,
          created?.labels ?? []
        );
      }
      if (created?.error) next.variants ??= created.error;
      const first = Object.keys(next)[0];
      focusField.current = first;
      selectTab(fieldSection[first] ?? 0);
      setErrors(next);
      setError("Revisa los campos indicados.");
      return;
    }
    lock.current = true;
    setSavingClose(close);
    setBusy(true);
    setError("");
    setErrors({});
    setNotice("");
    try {
      const saved = await call<CatalogProduct>(
        "/admin/products" + (record ? "/" + record.id : ""),
        { method: record ? "PUT" : "POST", body: JSON.stringify(parsed.data) }
      );
      const value = productDraft(saved, parsed.data.complementaryIds);
      setRecord(saved);
      setDraft(value);
      setColors([]);
      setBaseline(snapshot(value));
      setPhotos(saved.images);
      // "Tallas y colores" goes away once the product exists.
      setTab((current) => (current > 3 ? 0 : current));
      changed.current = true;
      setConflict(false);
      setNotice("Prenda guardada. Puedes seguir completándola.");
      if (close) onClose(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo guardar. Intenta de nuevo."
      );
      setConflict(e instanceof ApiError && e.status === 409);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function reload() {
    setConfirmReload(false);
    setLoading(true);
    setVisited([true, false, false, false, false]);
    setTab(0);
    setRevision((v) => v + 1);
  }
  const blocked = busy || loading || loadFailed;
  const navigation = (
    <div
      className="admin-modal-tabs"
      role="tablist"
      aria-label="Secciones de la prenda"
    >
      {sections.map((label, i) => (
        <button
          type="button"
          role="tab"
          id={id + "tab" + i}
          aria-selected={tab === i}
          aria-controls={id + "panel" + i}
          tabIndex={tab === i ? 0 : -1}
          key={label}
          disabled={loading || loadFailed}
          onClick={() => selectTab(i)}
          onKeyDown={(e) => {
            let next = i;
            if (e.key === "ArrowRight") next = (i + 1) % sections.length;
            else if (e.key === "ArrowLeft")
              next = (i + sections.length - 1) % sections.length;
            else if (e.key === "Home") next = 0;
            else if (e.key === "End") next = sections.length - 1;
            else return;
            e.preventDefault();
            selectTab(next);
            document.getElementById(id + "tab" + next)?.focus();
          }}
        >
          {label}
          {Object.keys(errors).some((key) => fieldSection[key] === i) && (
            <span
              className="admin-tab-error"
              role="img"
              aria-label="Contiene errores"
            >
              <TriangleAlert aria-hidden="true" size={14} strokeWidth={2} />
            </span>
          )}
        </button>
      ))}
    </div>
  );
  const panel = (index: number) => ({
    id: id + "panel" + index,
    role: "tabpanel" as const,
    "aria-labelledby": id + "tab" + index,
    hidden: tab !== index,
  });
  return (
    <AdminModal
      title={record ? "Editar producto: " + record.name : "Nuevo producto"}
      dirty={dirty}
      busy={busy || uploading}
      onClose={() => onClose(changed.current)}
      navigation={navigation}
      footer={
        <>
          <p role="status">
            {uploading
              ? "Subiendo fotografías…"
              : unresolved
                ? "Resuelve o elimina las fotografías pendientes antes de guardar."
                : dirty
                  ? "Cambios sin guardar"
                  : record
                    ? "Todos los cambios están guardados"
                    : "Completa los datos esenciales para crear la prenda."}
          </p>
          <div className="flex flex-wrap gap-3">
            <AdminButton
              type="submit"
              form={formId}
              pending={busy && !savingClose}
              disabled={blocked || uploading || unresolved}
              variant="primary"
              icon={Save}
            >
              Guardar cambios
            </AdminButton>
            <AdminButton
              type="button"
              disabled={blocked || uploading || unresolved}
              pending={busy && savingClose}
              icon={SaveAll}
              onClick={() => void save(true)}
            >
              Guardar y cerrar
            </AdminButton>
          </div>
        </>
      }
    >
      {loading && <Spinner label="Cargando prenda…" />}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {loadFailed && (
        <AdminButton type="button" icon={RotateCw} onClick={reload}>
          Reintentar carga
        </AdminButton>
      )}
      {conflict && !confirmReload && (
        <AdminButton
          type="button"
          icon={RotateCw}
          onClick={() => setConfirmReload(true)}
        >
          Recargar producto
        </AdminButton>
      )}
      {confirmReload && (
        <div className="admin-inline-confirm">
          <p>Recargar descartará los cambios sin guardar.</p>
          <AdminButton type="button" onClick={() => setConfirmReload(false)}>
            Seguir editando
          </AdminButton>
          <AdminButton
            type="button"
            variant="danger"
            icon={Undo2}
            onClick={reload}
          >
            Descartar y recargar
          </AdminButton>
        </div>
      )}
      {!record && !!proposal?.warnings.length && (
        <section
          className="admin-proposal"
          aria-label="Pendientes del borrador"
        >
          <h3>Borrador de la IA: revisa antes de guardar</h3>
          <ul>
            {proposal.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </section>
      )}
      {!loading && !loadFailed && (
        <form
          id={formId}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save(false);
          }}
        >
          <fieldset disabled={busy} className="min-w-0">
            <div {...panel(0)} className="space-y-5">
              <p>
                Completa estos datos para guardar la prenda. Las fotografías y
                los detalles pueden añadirse después.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <label>
                  Nombre
                  <input
                    {...fieldProps("name", id + "namecount")}
                    name="name"
                    required
                    maxLength={fieldLimits.name}
                    value={draft.name}
                    onChange={(e) => update({ name: e.target.value })}
                  />
                  <CharCounter
                    id={id + "namecount"}
                    length={draft.name.length}
                    max={fieldLimits.name}
                  />
                  {fieldError("name")}
                </label>
                <label>
                  Dirección del producto
                  <input
                    {...fieldProps("slug", id + "slugcount")}
                    name="slug"
                    required
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={fieldLimits.slug}
                    value={draft.slug}
                    placeholder="camiseta-esencial"
                    onChange={(e) =>
                      update({
                        slug: filterSlug(e.target.value).slice(
                          0,
                          fieldLimits.slug
                        ),
                      })
                    }
                  />
                  <CharCounter
                    id={id + "slugcount"}
                    length={draft.slug.length}
                    max={fieldLimits.slug}
                  />
                  {fieldError("slug")}
                </label>
                <label>
                  Precio de venta MXN
                  <NumericInput
                    {...fieldProps("salePrice")}
                    name="salePrice"
                    required
                    intDigits={fieldLimits.moneyIntDigits}
                    decimals={2}
                    placeholder="0.00"
                    value={draft.salePrice}
                    onValueChange={(salePrice) => update({ salePrice })}
                  />
                  {fieldError("salePrice")}
                </label>
                <label className="admin-check-label">
                  <input
                    name="archived"
                    type="checkbox"
                    checked={draft.isArchived}
                    onChange={(e) => update({ isArchived: e.target.checked })}
                  />{" "}
                  Archivar producto
                </label>
              </div>
              <fieldset id={id + "categoryIds"} tabIndex={-1}>
                <legend>Categorías (elige al menos una)</legend>
                {fieldError("categoryIds")}
                <div className="flex flex-wrap gap-5">
                  {categories.map((c) => (
                    <label className="admin-check-label" key={c.id}>
                      <input
                        type="checkbox"
                        name="category"
                        checked={draft.categoryIds.includes(c.id)}
                        onChange={(e) =>
                          update({
                            categoryIds: e.target.checked
                              ? [...draft.categoryIds, c.id]
                              : draft.categoryIds.filter((v) => v !== c.id),
                          })
                        }
                      />
                      {c.name}
                    </label>
                  ))}
                </div>
                {!categories.length && (
                  <p>
                    No hay categorías disponibles. Cierra el editor y reintenta
                    su carga.
                  </p>
                )}
              </fieldset>
            </div>
            <div {...panel(1)}>
              <div id={id + "images"} tabIndex={-1}>
                {fieldError("images")}
                {visited[1] && (
                  <ProductMediaEditor
                    key={(record?.id ?? "new") + ":" + (record?.version ?? 0)}
                    initialImages={photos}
                    name={draft.name}
                    colors={
                      record
                        ? productColors(record.variants)
                        : colors.filter((c) => c.name.trim())
                    }
                    call={call}
                    disabled={busy}
                    onChange={(next) => {
                      setPhotos(next);
                      update({
                        images: next.map(({ path, alt, color }) => ({
                          path,
                          alt,
                          color,
                        })),
                      });
                    }}
                    onState={(active, pending) => {
                      setUploading(active);
                      setUnresolved(pending);
                    }}
                  />
                )}
              </div>
            </div>
            <div {...panel(2)}>
              <ProductDetailsSection
                draft={draft}
                update={update}
                error={fieldError}
                id={id}
              />
            </div>
            <div {...panel(3)}>
              <div id={id + "complementaryIds"} tabIndex={-1}>
                {fieldError("complementaryIds")}
                {visited[3] && (
                  <ProductLookSection
                    enabled={tab === 3}
                    productId={record?.id ?? null}
                    selected={draft.complementaryIds}
                    initialProducts={related}
                    onChange={(ids) => update({ complementaryIds: ids })}
                    call={call}
                    disabled={busy}
                  />
                )}
              </div>
            </div>
            {!record && (
              <div {...panel(4)}>
                <div id={id + "variants"} tabIndex={-1}>
                  {fieldError("variants")}
                  <ProductVariantsSection
                    productName={draft.name}
                    colors={colors}
                    onChange={(next) => {
                      setColors(next);
                      setNotice("");
                    }}
                  />
                </div>
              </div>
            )}
          </fieldset>
        </form>
      )}
    </AdminModal>
  );
}
