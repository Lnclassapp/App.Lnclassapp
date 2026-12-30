import { db } from "@lnclass/db"
import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import type { SchoolSelection } from "@lnclass/domain/school/dtos/school-selection"
import { linkRegeneration } from "#server/infrastructure/classroom/repositories/link-regeneration.ts"
import { regenerationSelection } from "#server/infrastructure/school/repositories/school-scope.ts"
import { countAll } from "./sql.ts"

/** null hors d'une DRENA ou d'un établissement, ou si le public_id ne désigne plus rien. */
export type CodeRegenerationScope = { drenaName: string | null; schoolName: string | null }
export type CodeRegenerationPreview = { target: string; count: number; scope: CodeRegenerationScope; schoolYear: string | null }

/** Ce que la modale d'une régénération de masse annonce : le nombre d'objets et la portée lisible ; jamais un code ni un jeton. */
export class CodeRegenerationPreviewQuery {
  /** target : « school_codes » ou « classroom_links » ; schoolYear : null pour toutes les années, ignorée pour les codes. */
  async call(input: { target: string; selection: SchoolSelection; schoolYear: string | null }): Promise<CodeRegenerationPreview> {
    const { target, selection } = input
    const isCodes = target === ImportKind.SCHOOL_CODE_REGENERATION
    const schoolYear = isCodes ? null : input.schoolYear
    // Les mêmes portées que les repositories (ADR-0096 §4.5) : le nombre confirmé est celui de la tâche.
    const { count } = await (isCodes
      ? db().selectFrom("schools").where(regenerationSelection(selection)).select(countAll).executeTakeFirstOrThrow()
      : linkRegeneration({ selection, schoolYear }).select(countAll).executeTakeFirstOrThrow())
    return { target, count, scope: await this.scope(selection), schoolYear }
  }

  /** Noms lisibles de la sélection, aussi pour le sous-titre du rapport. */
  async scope({ drena, school }: SchoolSelection): Promise<CodeRegenerationScope> {
    return {
      drenaName: drena !== null && school === null ? await nameOf("drenas", drena) : null,
      schoolName: school !== null ? await nameOf("schools", school) : null,
    }
  }
}

const nameOf = async (table: "drenas" | "schools", publicId: string): Promise<string | null> =>
  (await db().selectFrom(table).where("public_id", "=", publicId).select("name").executeTakeFirst())?.name ?? null
