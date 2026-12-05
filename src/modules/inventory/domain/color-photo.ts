export type ColorPhotoSource = {
  url: string;
  alt: string;
  color?: string | null;
  position: number;
};

/**
 * Base photo for a variant color. Tries a photo tagged with that color,
 * then a general photo (no color), then the cover. `exact` is false when the
 * photo is not specific to the color.
 */
export function colorPhoto<T extends ColorPhotoSource>(
  images: readonly T[],
  color: string
): { image: T; exact: boolean } | null {
  const ordered = [...images].sort((a, b) => a.position - b.position);
  const own = ordered.find((im) => im.color === color);
  if (own) return { image: own, exact: true };
  const fallback = ordered.find((im) => !im.color) ?? ordered[0];
  return fallback ? { image: fallback, exact: false } : null;
}
