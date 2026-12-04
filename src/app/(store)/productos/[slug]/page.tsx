import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import ProductDetail from "@/components/shop/ProductDetail";
import InfoPage from "@/components/sections/InfoPage";
import StoreAction from "@/components/ui/StoreAction";
import { api, ApiError } from "@/lib/api";
import type { CatalogProduct } from "../../../../../supabase/functions/_shared/contracts";

type Props = { params: Promise<{ slug: string }> };

/** Shared by generateMetadata and the page so the API is hit once per request. */
const loadProduct = cache(
  async (
    slug: string
  ): Promise<{ product?: CatalogProduct; error?: string }> => {
    try {
      return {
        product: await api<CatalogProduct>(
          "/products/" + encodeURIComponent(slug)
        ),
      };
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) notFound();
      return { error: (e as Error).message };
    }
  }
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { product } = await loadProduct((await params).slug);
  if (!product) return { title: "Producto — Lowkey Saints" };
  const title = `${product.name} — Lowkey Saints`;
  const description =
    product.description?.slice(0, 160) ||
    "Descubre esta pieza de Lowkey Saints.";
  const image = product.images[0];
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: image ? [{ url: image.url, alt: image.alt || product.name }] : [],
    },
  };
}

export default async function Page({ params }: Props) {
  const { product, error } = await loadProduct((await params).slug);
  if (product) return <ProductDetail product={product} />;
  return (
    <InfoPage
      eyebrow="Catálogo"
      title="No pudimos cargar esta pieza"
      intro={
        <p role="alert">{error || "Inténtalo de nuevo en unos minutos."}</p>
      }
    >
      <StoreAction href="/#catalogo">Volver al catálogo</StoreAction>
    </InfoPage>
  );
}
