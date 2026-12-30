/** text.to_s.first(limit) de Ruby : coupé en caractères, pas en unités UTF-16. */
export const firstCharacters = (text: string | null | undefined, limit: number): string => [...(text ?? "")].slice(0, limit).join("")

/** …first(limit).presence : un texte vide ou blanc devient null. */
export const boundedPresence = (text: string | null | undefined, limit: number): string | null => {
  const cut = firstCharacters(text, limit)
  return cut.trim() === "" ? null : cut
}
