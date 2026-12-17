"use server";
import {
  financialPricesInput,
  financialSettingsInput,
} from "../../../../supabase/functions/_shared/financial-contracts";

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { api, ApiError } from "@/lib/api";
import { getAdminToken } from "@/server/auth/supabase";
import {
  type CatalogProduct,
  archiveInput,
  id,
  productCreateInput,
  productInput,
  stockInput,
  variantInput,
  variantUpdateInput,
} from "../../../../supabase/functions/_shared/contracts";

async function mutate<T = never>(
  path: string,
  method: string,
  schema: z.ZodType,
  input: unknown,
  includeData = false
) {
  try {
    const value = schema.parse(input);
    // The API verifies the token and the permission for this route, so the
    // action makes a single call. Workspaces refetch their own lists after a
    // save, so no admin path is revalidated here.
    const data = await api<T>(
      path,
      { method, body: JSON.stringify(value) },
      await getAdminToken()
    );
    return { ok: true as const, ...(includeData ? { data } : {}) };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof z.ZodError)
      return {
        ok: false as const,
        status: 400,
        message: "Revisa los campos del formulario",
        fields: z.flattenError(error).fieldErrors,
      };
    return {
      ok: false as const,
      status: error instanceof ApiError ? error.status : 500,
      message:
        error instanceof ApiError
          ? error.message
          : "No se pudo guardar. Intenta de nuevo.",
    };
  }
}

export async function saveProduct(productId: string | null, input: unknown) {
  if (productId !== null && !id.safeParse(productId).success)
    return { ok: false as const, status: 400, message: "Producto inválido" };
  return mutate<CatalogProduct>(
    "/admin/products" + (productId ? "/" + productId : ""),
    productId ? "PUT" : "POST",
    productId ? productInput : productCreateInput,
    input,
    true
  );
}
export async function setProductArchived(productId: string, input: unknown) {
  if (!id.safeParse(productId).success)
    return { ok: false as const, status: 400, message: "Producto inválido" };
  return mutate("/admin/products/" + productId, "PATCH", archiveInput, input);
}
export async function saveVariant(variantId: string | null, input: unknown) {
  if (variantId !== null && !id.safeParse(variantId).success)
    return { ok: false as const, status: 400, message: "Variante inválida" };
  return mutate(
    "/admin/variants" + (variantId ? "/" + variantId : ""),
    variantId ? "PATCH" : "POST",
    variantId ? variantUpdateInput : variantInput,
    input
  );
}
export async function updateStock(input: unknown) {
  return mutate("/admin/stock", "PATCH", stockInput, input);
}

export async function saveFinancialPrices(productId: string, input: unknown) {
  if (!id.safeParse(productId).success)
    return { ok: false as const, status: 400, message: "Producto inválido" };
  return mutate(
    "/admin/finances/products/" + productId,
    "PATCH",
    financialPricesInput,
    input
  );
}
export async function saveFinancialSettings(input: unknown) {
  return mutate(
    "/admin/finances/settings",
    "PUT",
    financialSettingsInput,
    input
  );
}
