import { isBlank, strip } from "@lnclass/domain/shared/natural-key"
import type { SchoolRow, SchoolSearchModel, SchoolSearchResult } from "#contracts/school/school-searches.ts"
import {
  SchoolSearchQuery,
  type SchoolSearchQueryResult,
  type SchoolSearchQueryRow,
} from "#server/infrastructure/school/queries/school-search-query.ts"

const toRow = ({ publicId, name, drenaName }: SchoolSearchQueryRow): SchoolRow => ({ publicId, name, drenaName })
export const toSearchResult = (result: SchoolSearchQueryResult | null): SchoolSearchResult | null =>
  result && { rows: result.rows.map(toRow), more: result.more }

/**
 * Le champ établissement d'une page, pour l'établissement choisi et la saisie relue (`school_q`). Une recherche qui ne contient plus
 * l'établissement choisi le retire : sa liste ne l'envoie plus.
 */
export async function schoolSearchModel(schoolPublicId: string | null, schoolQ: string | null | undefined): Promise<SchoolSearchModel> {
  const query = new SchoolSearchQuery()
  const term = isBlank(schoolQ ?? "") ? null : strip(schoolQ ?? "")
  const result = term === null ? null : await query.call({ term })
  const chosen = await query.find({ publicId: schoolPublicId })
  const isListed = !result || result.rows.some((row) => row.publicId === chosen?.publicId)
  return { chosen: chosen && isListed ? toRow(chosen) : null, result: toSearchResult(result), term }
}

/** La DRENA de l'établissement envoyé, s'il est actif ; sinon aucune, jamais celle du client : la saisie la dit manquante. */
export async function withSchoolDrena<T extends { readonly schoolPublicId?: string | null }>(
  fields: T,
): Promise<T & { drenaPublicId: string | null }> {
  const school = await new SchoolSearchQuery().find({ publicId: fields.schoolPublicId ?? null })
  return { ...fields, drenaPublicId: school?.drenaPublicId ?? null }
}
