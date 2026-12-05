"use client";
import type { InputHTMLAttributes } from "react";
import { filterDecimal, filterInteger } from "@/lib/input-filters";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "onChange" | "inputMode" | "max"
> & {
  value: string;
  onValueChange: (value: string) => void;
  /** Dígitos enteros permitidos. */
  intDigits: number;
  /** Decimales permitidos; 0 para enteros. */
  decimals?: number;
  /** Valor máximo; se bloquea lo que lo exceda. */
  max?: number;
};

/**
 * Campo numérico del admin. Usa type="text" + inputMode porque type="number"
 * deja escribir "e", "+", "-" y varios puntos. Las teclas que producirían un
 * valor inválido simplemente no tienen efecto.
 */
export default function NumericInput({
  value,
  onValueChange,
  intDigits,
  decimals = 0,
  max,
  autoComplete = "off",
  ...rest
}: Props) {
  return (
    <input
      {...rest}
      type="text"
      inputMode={decimals > 0 ? "decimal" : "numeric"}
      autoComplete={autoComplete}
      value={value}
      onChange={(e) =>
        onValueChange(
          decimals > 0
            ? filterDecimal(e.target.value, value, { intDigits, decimals, max })
            : filterInteger(e.target.value, value, {
                max: max ?? 10 ** intDigits - 1,
              })
        )
      }
    />
  );
}
