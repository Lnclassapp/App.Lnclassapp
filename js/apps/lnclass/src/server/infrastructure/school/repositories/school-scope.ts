import { sql } from "@lnclass/db"
import { School } from "@lnclass/domain/school/entities/school"
import { NaturalKey } from "@lnclass/domain/shared/natural-key"
import type { RawBuilder, SqlBool } from "kysely"

// La recherche ignore casse et accents sans extension PostgreSQL : les deux côtés passent par la même table.
const ACCENTED = "àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ"
const PLAIN = "aaaceeeeiioouuuyaaaceeeeiioouuuy"
const searchable = (column: string) => sql`translate(lower(${sql.ref(column)}), ${sql.lit(ACCENTED)}, ${sql.lit(PLAIN)})`

export type SchoolFilters = {
  readonly drena?: string | null
  readonly schoolType?: string | null
  readonly cycle?: string | null
  readonly status?: string | null
  readonly search?: string | null
}

/**
 * ADR-0096 §4.5 : une seule définition des filtres de la liste « Établissements », lue par la liste, la modale et les
 * régénérations de masse. Une condition sur `schools` ; une valeur hors de sa liste fermée est ignorée, comme à l'écran.
 */
export const listFiltered = ({ drena, schoolType, cycle, status, search }: SchoolFilters): RawBuilder<SqlBool> => {
  const conditions = [sql<SqlBool>`true`]
  if (drena?.trim()) conditions.push(sql`schools.drena_id IN (SELECT id FROM drenas WHERE public_id = ${drena})`)
  if (isIn(School.SCHOOL_TYPES, schoolType)) conditions.push(sql`schools.school_type = ${schoolType}`)
  if (isIn(School.CYCLES, cycle)) conditions.push(sql`schools.cycle = ${cycle}`)
  if (isIn(School.STATUSES, status)) conditions.push(sql`schools.status = ${status}`)
  const term = NaturalKey.normalize(search ?? "")
  if (term !== "") {
    const pattern = `%${term.replace(/[\\%_]/g, "\\$&")}%`
    // IE-21 (ADR-0083 §4.5) : nom ou sigle seulement.
    conditions.push(sql`(${searchable("schools.name")} LIKE ${pattern} OR ${searchable("schools.sigle")} LIKE ${pattern})`)
  }
  return sql.join(conditions, sql` AND `) as RawBuilder<SqlBool>
}

/** Sélection d'une régénération de masse (SchoolSelection) : un établissement, ou les filtres de la liste. */
export const regenerationSelection = (selection: SchoolFilters & { readonly school: string | null }): RawBuilder<SqlBool> =>
  selection.school === null ? listFiltered(selection) : sql<SqlBool>`schools.public_id = ${selection.school}`

const isIn = (values: readonly string[], value: string | null | undefined): boolean => value != null && values.includes(value)
