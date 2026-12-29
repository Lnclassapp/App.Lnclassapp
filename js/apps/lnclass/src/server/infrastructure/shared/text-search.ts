import { sql } from "@lnclass/db"
import { NaturalKey } from "@lnclass/domain/shared/natural-key"
import type { RawBuilder, SqlBool } from "kysely"

export const ACCENTED = "àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ"
export const PLAIN = "aaaceeeeiioouuuyaaaceeeeiioouuuy"

type Filterable<Q> = { where(expression: RawBuilder<SqlBool>): Q }

const normalize = (term: string | null): string => NaturalKey.normalize(term)
// Les jokers de LIKE tapés par la personne sont cherchés tels quels.
const escapeLike = (term: string): string => term.replace(/[\\%_]/g, "\\$&")

/** La condition seule, entre parenthèses ; null quand le terme est vide. `columns` : du SQL écrit par le code, jamais par l'utilisateur. */
function condition(term: string | null, { columns }: { columns: readonly string[] }): RawBuilder<SqlBool> | null {
  const normalized = normalize(term)
  if (normalized === "") return null
  const pattern = `%${escapeLike(normalized)}%`
  // « œ » et « æ » ne sont pas des lettres accentuées : le SQL les déplie comme `normalize`.
  const matches = columns.map(
    (column) =>
      sql<SqlBool>`translate(replace(replace(lower(${sql.raw(column)}), 'œ', 'oe'), 'æ', 'ae'), ${sql.lit(ACCENTED)}, ${sql.lit(PLAIN)}) LIKE ${pattern}`,
  )
  return sql<SqlBool>`(${sql.join(matches, sql` OR `)})`
}

/** La requête filtrée sur `columns`, ou la même quand le terme est vide. */
function apply<Q extends Filterable<Q>>(scope: Q, term: string | null, options: { columns: readonly string[] }): Q {
  const found = condition(term, options)
  return found ? scope.where(found) : scope
}

/** Recherche par nom, sans casse ni accents, commune aux listes cherchées pendant la frappe (UDR-0054 §3.9). */
export const TextSearch = { normalize, condition, apply }
