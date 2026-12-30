export const BLANK_MARKER = "___"
export type BlankSegment = readonly ["text", string] | readonly ["blank", number]

/**
 * « AN = ___ MN = ___ » → texte, case 0, texte, case 1. Aucun texte vide ; un énoncé sans `___` reste un seul texte : l'écran place
 * alors lui-même sa case unique.
 */
export const blankSegments = (content: string | null): BlankSegment[] =>
  (content ?? "")
    .split(BLANK_MARKER)
    .flatMap((text, index): BlankSegment[] => [
      ...(index > 0 ? [["blank", index - 1] as const] : []),
      ...(text === "" ? [] : [["text", text] as const]),
    ])

/** La phrase avant et après son premier `___` ; after vaut null sans case. */
export function splitAtBlank(content: string): { before: string; after: string | null } {
  const at = content.indexOf(BLANK_MARKER)
  return at < 0 ? { before: content, after: null } : { before: content.slice(0, at), after: content.slice(at + BLANK_MARKER.length) }
}
