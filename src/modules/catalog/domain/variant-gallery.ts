/**
 * Galería y selección inicial de la ficha de producto. Funciones puras para
 * poder probarlas sin React.
 */

export interface GalleryImage {
  id: string;
  url: string;
  alt: string;
  /** Color de variante que muestra la foto; null = foto general. */
  color: string | null;
  position: number;
}

/**
 * Fotos para un color: primero las de ese color, luego las generales. Las de
 * otros colores se omiten. Si el producto no tiene ninguna foto aplicable
 * (todas son de otros colores), se muestran todas para no dejar la ficha vacía.
 */
export function colorGallery<T extends GalleryImage>(
  images: readonly T[],
  color: string | undefined
): T[] {
  const ordered = [...images].sort((a, b) => a.position - b.position);
  if (!color) return ordered;
  const own = ordered.filter((im) => im.color === color);
  const general = ordered.filter((im) => !im.color);
  const gallery = [...own, ...general];
  return gallery.length ? gallery : ordered;
}

interface SelectableVariant {
  id: string;
  stock: number;
  isArchived?: boolean;
}

/**
 * Variante que la ficha muestra al abrir: la primera con existencias, para no
 * abrir en un botón desactivado. Si todas están agotadas, la primera.
 */
export function initialVariantId(
  variants: readonly SelectableVariant[]
): string {
  const active = variants.filter((v) => !v.isArchived);
  return (active.find((v) => v.stock > 0) ?? active[0])?.id ?? "";
}
