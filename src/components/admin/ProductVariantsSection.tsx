import AdminButton from "./AdminButton";
import NumericInput from "./fields/NumericInput";
import { Plus, Trash2 } from "lucide-react";
import { filterSku } from "@/lib/input-filters";
import { fieldLimits } from "../../../supabase/functions/_shared/contracts";
import {
  newColor,
  newSize,
  skuSuggestions,
  type NewVariantColor,
  type NewVariantSize,
} from "./new-variants";

/** Sizes, colors and initial stock of a product that does not exist yet. */
export default function ProductVariantsSection({
  productName,
  colors,
  onChange,
}: {
  productName: string;
  colors: NewVariantColor[];
  onChange: (colors: NewVariantColor[]) => void;
}) {
  const suggestions = skuSuggestions(productName, colors);
  const count = colors.reduce((total, c) => total + c.sizes.length, 0);
  function patchColor(key: string, patch: Partial<NewVariantColor>) {
    onChange(colors.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }
  function patchSize(
    color: NewVariantColor,
    key: string,
    patch: Partial<NewVariantSize>
  ) {
    patchColor(color.key, {
      sizes: color.sizes.map((s) => (s.key === key ? { ...s, ...patch } : s)),
    });
  }
  return (
    <div className="space-y-5">
      <p>
        Agrega cada color con sus tallas y existencias. Puedes dejarlo vacío y
        hacerlo después en Variantes e Inventario.
      </p>
      {colors.map((color, i) => {
        const label = color.name.trim() || `Color ${i + 1}`;
        return (
          <fieldset
            key={color.key}
            className="admin-new-color"
            aria-label={`Color ${label}`}
          >
            <div className="admin-new-color__header">
              <label>
                Color
                <input
                  aria-label={`Nombre del color ${i + 1}`}
                  value={color.name}
                  maxLength={fieldLimits.color}
                  autoComplete="off"
                  placeholder="Negro"
                  onChange={(e) =>
                    patchColor(color.key, { name: e.target.value })
                  }
                />
              </label>
              <label>
                Tono
                <input
                  type="color"
                  aria-label={`Tono de ${label}`}
                  value={color.hex}
                  onChange={(e) =>
                    patchColor(color.key, { hex: e.target.value })
                  }
                />
              </label>
              <AdminButton
                type="button"
                variant="danger"
                iconOnly
                icon={Trash2}
                aria-label={`Quitar ${label}`}
                className="self-end"
                onClick={() =>
                  onChange(colors.filter((c) => c.key !== color.key))
                }
              />
            </div>
            {color.sizes.map((size, j) => {
              const row = `${label}, talla ${size.size.trim() || j + 1}`;
              return (
                <div className="admin-new-size" key={size.key}>
                  <label>
                    Talla
                    <input
                      aria-label={`Talla ${j + 1} de ${label}`}
                      value={size.size}
                      maxLength={fieldLimits.size}
                      autoComplete="off"
                      placeholder="M"
                      onChange={(e) =>
                        patchSize(color, size.key, { size: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Existencias
                    <NumericInput
                      aria-label={`Existencias de ${row}`}
                      intDigits={6}
                      max={fieldLimits.stockMax}
                      placeholder="0"
                      value={size.stock}
                      onValueChange={(stock) =>
                        patchSize(color, size.key, { stock })
                      }
                    />
                  </label>
                  <label>
                    SKU
                    <input
                      aria-label={`SKU de ${row}`}
                      value={size.sku}
                      maxLength={fieldLimits.sku}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={suggestions.get(size.key)}
                      onChange={(e) =>
                        patchSize(color, size.key, {
                          sku: filterSku(e.target.value).slice(
                            0,
                            fieldLimits.sku
                          ),
                        })
                      }
                    />
                  </label>
                  <AdminButton
                    type="button"
                    variant="danger"
                    iconOnly
                    icon={Trash2}
                    aria-label={`Quitar ${row}`}
                    className="self-end"
                    onClick={() =>
                      patchColor(color.key, {
                        sizes: color.sizes.filter((s) => s.key !== size.key),
                      })
                    }
                  />
                </div>
              );
            })}
            <AdminButton
              type="button"
              size="sm"
              icon={Plus}
              disabled={count >= 100}
              aria-label={`Agregar talla a ${label}`}
              onClick={() =>
                patchColor(color.key, { sizes: [...color.sizes, newSize()] })
              }
            >
              Agregar talla
            </AdminButton>
          </fieldset>
        );
      })}
      {count > 0 && (
        <p className="text-[var(--admin-muted)]">
          Si dejas un SKU vacío, se usa el sugerido.
        </p>
      )}
      <AdminButton
        type="button"
        icon={Plus}
        disabled={count >= 100}
        onClick={() => onChange([...colors, newColor(colors.at(-1))])}
      >
        Agregar color
      </AdminButton>
    </div>
  );
}
