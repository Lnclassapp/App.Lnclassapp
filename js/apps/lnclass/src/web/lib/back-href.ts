/** Retour vers une liste filtrée : la provenance si elle est de ce site et que son chemin est exactement `from`, sinon `fallback`. */
export function backHref(fallback: string, { from, referrer, origin }: { from: string; referrer: string; origin: string }): string {
  if (!URL.canParse(referrer)) return fallback
  const url = new URL(referrer)
  return /^https?:$/.test(url.protocol) && url.origin === origin && url.pathname === from ? `${url.pathname}${url.search}` : fallback
}
