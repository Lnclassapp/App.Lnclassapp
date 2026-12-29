import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import { SchoolSelection } from "@lnclass/domain/school/dtos/school-selection"
import { School } from "@lnclass/domain/school/entities/school"
import type { ImportSelectionModel } from "#contracts/teams/imports.ts"
import common from "#i18n/generated/shared/common.ts"
import regenerations from "#i18n/generated/teams/code_regenerations.ts"
import schools from "#i18n/generated/teams/schools.ts"
import { scope } from "#i18n/index.ts"

const t = scope(regenerations, "teams.imports.show.selection")
const tTypes = scope(common, "school_types")
const tStatuses = scope(common, "school_statuses")
const tCycles = scope(schools, "teams.schools.cycles")

const labelOf = (values: readonly string[], value: string | null, label: (key: string) => string): string[] =>
  value !== null && values.includes(value) ? [label(`.${value}`)] : []

/**
 * Filtres autres que la DRENA et l'établissement, dans l'ordre de la liste : « Public · Active · « moderne » ».
 * Une valeur hors de sa liste fermée est ignorée, comme par la liste.
 */
export const codeRegenerationFilterLabels = ({ schoolType, cycle, status, search }: SchoolSelection): string[] => [
  ...labelOf(School.SCHOOL_TYPES, schoolType, tTypes.dynamic),
  ...labelOf(School.CYCLES, cycle, tCycles.dynamic),
  ...labelOf(School.STATUSES, status, tStatuses.dynamic),
  ...(search === null ? [] : [t("teams.code_regenerations.form.search", { search })]),
]

/** Le sous-titre du rapport d'une régénération : « Sélection : DRENA Abidjan 1 · Public · année 2026-2027 ». */
export function codeRegenerationSelectionLabel({ kind, selection: raw, scope }: ImportSelectionModel & { kind: string }): string {
  const selection = SchoolSelection.from(raw)
  const parts = selection.school === null ? selectionParts(selection, scope.drenaName) : [scope.schoolName ?? t(".unknown_school")]
  if (kind === ImportKind.CLASSROOM_LINK_REGENERATION) {
    const year = raw["school_year"]
    parts.push(typeof year === "string" ? t(".school_year", { year }) : t(".all_years"))
  }
  return t(".label", { parts: parts.join(" · ") })
}

function selectionParts(selection: SchoolSelection, drenaName: string | null): string[] {
  const drena = selection.drena === null ? [] : [drenaName === null ? t(".unknown_drena") : t(".drena", { name: drenaName })]
  const parts = [...drena, ...codeRegenerationFilterLabels(selection)]
  return parts.length > 0 ? parts : [t(".all")]
}
