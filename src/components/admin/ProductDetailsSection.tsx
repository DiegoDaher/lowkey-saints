import AdminButton from "./AdminButton";
import { Plus, Trash2 } from "lucide-react";
import type { ProductDraft } from "./product-draft";
import NumericInput from "./fields/NumericInput";
import CharCounter from "./fields/CharCounter";
import { fieldLimits } from "../../../supabase/functions/_shared/contracts";

const longTexts = [
  ["description", "Descripción"],
  ["materials", "Materiales"],
  ["specifications", "Especificaciones"],
] as const;
const sizeColumns = [
  ["chestCm", "Pecho"],
  ["waistCm", "Cintura"],
  ["hipCm", "Cadera"],
] as const;
type Measurement = ProductDraft["measurements"][number];

export default function ProductDetailsSection({
  draft,
  update,
  error,
  id,
}: {
  draft: ProductDraft;
  update: (patch: Partial<ProductDraft>) => void;
  error: (field: string) => React.ReactNode;
  id: string;
}) {
  function setMeasurement(i: number, patch: Partial<Measurement>) {
    update({
      measurements: draft.measurements.map((v, j) =>
        j === i ? { ...v, ...patch } : v
      ),
    });
  }
  return (
    <div className="space-y-5">
      {longTexts.map(([key, label]) => (
        <div key={key}>
          <label htmlFor={id + key}>{label}</label>
          <textarea
            id={id + key}
            name={key}
            value={draft[key]}
            rows={3}
            maxLength={fieldLimits[key]}
            aria-describedby={id + key + "count"}
            onChange={(e) => update({ [key]: e.target.value })}
          />
          <CharCounter
            id={id + key + "count"}
            length={draft[key].length}
            max={fieldLimits[key]}
          />
          {error(key)}
        </div>
      ))}
      <fieldset>
        <legend>Medidas por talla (cm)</legend>
        {error("measurements")}
        <div id={id + "measurements"} tabIndex={-1}>
          {draft.measurements.map((m, i) => (
            <div className="admin-measurement-row" key={i}>
              <label>
                Talla
                <input
                  aria-label={`Talla de medida ${i + 1}`}
                  value={m.size}
                  maxLength={fieldLimits.size}
                  autoComplete="off"
                  onChange={(e) => setMeasurement(i, { size: e.target.value })}
                />
              </label>
              {sizeColumns.map(([key, label]) => (
                <label key={key}>
                  {label}
                  <NumericInput
                    aria-label={`${label} de medida ${i + 1} en centímetros`}
                    intDigits={fieldLimits.cmIntDigits}
                    decimals={2}
                    value={m[key] ?? ""}
                    onValueChange={(v) =>
                      setMeasurement(i, { [key]: v || null })
                    }
                  />
                </label>
              ))}
              <AdminButton
                type="button"
                variant="danger"
                iconOnly
                icon={Trash2}
                aria-label={`Quitar talla ${i + 1}`}
                className="self-end"
                onClick={() =>
                  update({
                    measurements: draft.measurements.filter((_, j) => j !== i),
                  })
                }
              />
            </div>
          ))}
        </div>
        <AdminButton
          type="button"
          disabled={draft.measurements.length >= 30}
          icon={Plus}
          onClick={() =>
            update({
              measurements: [
                ...draft.measurements,
                { size: "", chestCm: null, waistCm: null, hipCm: null },
              ],
            })
          }
        >
          Agregar talla
        </AdminButton>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Estatura del modelo (cm)
          <NumericInput
            id={id + "modelHeightCm"}
            intDigits={fieldLimits.cmIntDigits}
            decimals={2}
            placeholder="175"
            value={draft.modelHeightCm ?? ""}
            onValueChange={(v) => update({ modelHeightCm: v || null })}
          />
          {error("modelHeightCm")}
        </label>
        <label>
          Talla usada por el modelo
          <input
            id={id + "modelSize"}
            value={draft.modelSize ?? ""}
            maxLength={fieldLimits.modelSize}
            autoComplete="off"
            onChange={(e) => update({ modelSize: e.target.value || null })}
          />
          {error("modelSize")}
        </label>
      </div>
    </div>
  );
}
