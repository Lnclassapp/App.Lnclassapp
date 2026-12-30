import generations from "#i18n/generated/teams/classroom_generations.ts"
import regenerations from "#i18n/generated/teams/code_regenerations.ts"
import imports from "#i18n/generated/teams/imports.ts"
import { scope } from "#i18n/index.ts"

const t = scope(imports, "teams.imports.statuses")
const ofGeneration = scope(generations, "teams.imports.status.by_kind")
const ofRegeneration = scope(regenerations, "teams.imports.status.by_kind")

/** Le statut d'un rapport d'import : le libellé propre à son type (« Génération en cours »), sinon celui des imports. */
export function importStatusLabel({ kind, status }: { kind: string; status: string }): string {
  const own = `.${kind}.statuses.${status}`
  return ofGeneration.maybe(own) ?? ofRegeneration.maybe(own) ?? t.dynamic(`.${status}`)
}
