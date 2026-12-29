import type { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import type { SchoolSelectionKey } from "@lnclass/domain/school/dtos/school-selection"
import { z } from "zod"
import { sentText } from "./some-field.ts"

export type CodeRegenerationTarget = (typeof ImportKind.CODE_REGENERATIONS)[number]
/** GET /teams/schools/code-regenerations/new : la sélection recomptée, et ce qu'elle nomme ; jamais un code ni un jeton. */
export type CodeRegenerationModel = {
  target: CodeRegenerationTarget
  /** Les valeurs présentes seulement, sous leurs noms d'adresse. */
  selection: Partial<Record<SchoolSelectionKey, string>>
  currentYearOnly: boolean
  count: number
  scope: { drenaName: string | null; schoolName: string | null }
  /** L'année scolaire en cours, que nomme le choix des liens. */
  schoolYear: string
}
/** Le corps d'un refus (422) : la fenêtre se redessine avec la sélection recomptée. */
export type CodeRegenerationRefusal = { errors: Record<string, string[]>; model: CodeRegenerationModel }

export const CodeRegenerationQueryString = z.record(z.string(), z.string())

/** Comme params.permit : tout est facultatif, une valeur d'une autre forme est ignorée. */
export const CodeRegenerationBody = z.object({
  target: sentText,
  typed_count: sentText,
  current_year_only: sentText,
  selection: z.record(z.string(), z.unknown()).optional().catch(undefined),
})
