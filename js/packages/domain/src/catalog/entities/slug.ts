import { parameterize } from "./ruby-text.ts"

export const Slug = {
  /** Slug unique précalculé pour les écritures en masse. taken : les slugs déjà pris, complétés par celui qui est rendu. */
  unique(baseName: string | null, { taken }: { taken: Set<string> }): string {
    const base = parameterize(baseName ?? "")
    let candidate = base
    for (let suffix = 2; taken.has(candidate); suffix++) candidate = `${base}-${suffix}`
    taken.add(candidate)
    return candidate
  },
}
