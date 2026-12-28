import { db, sql } from "@lnclass/db"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import type { RawBuilder, SqlBool } from "kysely"
import { TextSearch } from "#server/infrastructure/shared/text-search.ts"

export type SchoolSearchQueryRow = { publicId: string; name: string; drenaPublicId: string; drenaName: string }
/** more : un 21e établissement existe ; la personne ajoute un mot. */
export type SchoolSearchQueryResult = { rows: SchoolSearchQueryRow[]; more: boolean }

const LIMIT = 20
const MIN_LENGTH = 2
const MAX_LENGTH = 80
const MAX_WORDS = 6
// Les initiales du nom ne sont cherchées que pour un mot court (« nd », « cndp ») : un mot long y trouverait du bruit.
const INITIALS_MAX = 4

const ACCENTED = "àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ"
const PLAIN = "aaaceeeeiioouuuyaaaceeeeiioouuuy"
// Les mêmes expressions que les index trigrammes pour le nom et le sigle, donc sans paramètre lié.
const plain = (column: string): RawBuilder<string> =>
  sql<string>`translate(lower(${sql.ref(column)}), ${sql.lit(ACCENTED)}, ${sql.lit(PLAIN)})`
const NAME = plain("schools.name")
const COLUMNS = [NAME, plain("schools.sigle"), plain("drenas.name")]
// « Collège Notre-Dame de la Paix » → « cnddlp » : la première lettre ou le premier chiffre de chaque mot.
const INITIALS = sql<string>`regexp_replace(${NAME}, '([a-z0-9])[a-z0-9]*[^a-z0-9]*', '\\1', 'g')`

/** La recherche libre d'un établissement (nom, sigle, DRENA, initiales), à l'inscription. */
export class SchoolSearchQuery {
  static readonly LIMIT = LIMIT
  static readonly MAX_LENGTH = MAX_LENGTH

  /** null quand la saisie est trop courte (aucune requête). */
  async call({ term }: { term: string | null }): Promise<SchoolSearchQueryResult | null> {
    const words = SchoolSearchQuery.words(term)
    if (words.join("").length < MIN_LENGTH) return null

    const rows = await activeSchools()
      .where((eb) => eb.and(words.map(matching)))
      .orderBy(sql`CASE WHEN ${NAME} LIKE ${`${words[0]}%`} THEN 0 ELSE 1 END`)
      .orderBy("schools.name")
      .orderBy("schools.id")
      .limit(LIMIT + 1)
      .execute()
    return { rows: rows.slice(0, LIMIT), more: rows.length > LIMIT }
  }

  /** L'établissement choisi, actif, avec sa DRENA ; null sinon (inconnu, inactif, en brouillon : aucune différence). */
  async find({ publicId }: { publicId: string | null }): Promise<SchoolSearchQueryRow | null> {
    if (publicId === null || isBlank(publicId)) return null
    return (await activeSchools().where("schools.public_id", "=", publicId).executeTakeFirst()) ?? null
  }

  /** La saisie normalisée comme TextSearch, coupée, en mots : un mot d'une lettre (« l' », « d' ») est oublié, un chiffre gardé. */
  static words(term: string | null): string[] {
    const typed = [...(term ?? "")].slice(0, MAX_LENGTH).join("")
    return TextSearch.normalize(typed)
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 1 || /\d/.test(word))
      .slice(0, MAX_WORDS)
  }
}

const activeSchools = () =>
  db()
    .selectFrom("schools")
    .innerJoin("drenas", "drenas.id", "schools.drena_id")
    .where("schools.status", "=", "active")
    .select(["schools.public_id as publicId", "schools.name", "drenas.public_id as drenaPublicId", "drenas.name as drenaName"])

/** Un mot n'a que des lettres simples et des chiffres : aucun joker de LIKE à échapper. */
function matching(word: string): RawBuilder<SqlBool> {
  const columns = word.length <= INITIALS_MAX ? [...COLUMNS, INITIALS] : COLUMNS
  return sql<SqlBool>`(${sql.join(
    columns.map((column) => sql`${column} LIKE ${`%${word}%`}`),
    sql` OR `,
  )})`
}
