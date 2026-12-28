import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { db, isUniqueViolation, sql, transaction } from "@lnclass/db"
import { type BaseLevel, type BaseMaterial, BaseReferential } from "@lnclass/domain/catalog/entities/base-referential"
import { charLength, firstChars, parameterize } from "@lnclass/domain/catalog/entities/ruby-text"
import type { ReferentialCompleterPort, ReferentialCompletion } from "@lnclass/domain/catalog/ports/referential-completer-port"
import { Drena } from "@lnclass/domain/school/entities/drena"
import { DrenaRepository } from "#server/infrastructure/school/repositories/drena-repository.ts"
import { ProgramOrder } from "./program-order.ts"
import { RAILS_ROOT } from "./rails-root.ts"
import { frozenSlug } from "./rows.ts"

type Created = { -readonly [Kind in keyof ReferentialCompletion]: ReferentialCompletion[Kind][number][] }
type NamedKind = "levels" | "series" | "pairs" | "materials"

const MESSAGE_MAX = 160

/** ADR-0123 §8 : sur Develop, le référentiel manquant est créé ; rien d'existant n'est modifié ni supprimé. */
export class ReferentialCompleter implements ReferentialCompleterPort {
  readonly #drenas: string
  readonly #fillPlan: () => Promise<void>
  #created: Created = nothing()

  /** fillPlan ne change que dans les tests. */
  constructor({ drenas = join(RAILS_ROOT, "db/seeds/data/drenas.yml"), fillPlan = fillClassroomPlanEntries }: Options = {}) {
    this.#drenas = drenas
    this.#fillPlan = fillPlan
  }

  /**
   * Quatre étapes, chacune à l'abri : une interruption (base coupée, fichier absent…) est notée avec son message, ce qui a déjà été créé
   * reste au compte, et l'étape suivante est tentée.
   */
  async complete(): Promise<ReferentialCompletion> {
    this.#created = nothing()
    await this.#step("niveaux et séries", () => this.#levelsAndSeries())
    await this.#step("matières", async () => {
      for (const base of BaseReferential.PROGRAMME_MATERIALS) await this.#material(base)
    })
    await this.#step("barème", () => this.#planEntries())
    await this.#step("DRENA", async () => {
      for (const name of await readNames(this.#drenas)) await this.#drena(name)
    })
    return this.#created
  }

  async #levelsAndSeries(): Promise<void> {
    const levels = new Map<string, number | null>()
    for (const base of BaseReferential.LEVELS) levels.set(base.name, await this.#level(base))
    const series = new Map<string, number | null>()
    for (const name of new Set(Object.values(BaseReferential.SERIES_BY_LEVEL).flat())) series.set(name, await this.#series(name))
    for (const [level, names] of Object.entries(BaseReferential.SERIES_BY_LEVEL))
      for (const name of names) await this.#pair(levels.get(level) ?? null, series.get(name) ?? null, `${level} ${name}`)
  }

  async #level({ name, cycle, position: wanted }: BaseLevel): Promise<number | null> {
    const position = await freePosition(wanted)
    const label = position === wanted ? name : `${name} (position ${position})`
    const known = await idOf("levels", parameterize(name))
    return known ?? this.#create("levels", "niveau", label, async () => insertSlugged("levels", name, { position, cycle }))
  }

  async #series(name: string): Promise<number | null> {
    return (await idOf("series", parameterize(name))) ?? this.#create("series", "série", name, () => insertSlugged("series", name, {}))
  }

  async #pair(levelId: number | null, seriesId: number | null, label: string): Promise<void> {
    if (levelId === null || seriesId === null) return
    const pair = { level_id: levelId, series_id: seriesId }
    const known = await db().selectFrom("level_series").select("id").where("level_id", "=", levelId).where("series_id", "=", seriesId)
    if (await known.executeTakeFirst()) return
    await this.#create("pairs", "couple", label, async () => {
      const row = { ...pair, created_at: new Date() }
      return (await db().insertInto("level_series").values(row).returning("id").executeTakeFirstOrThrow()).id
    })
  }

  async #material({ name, shortname, category }: BaseMaterial): Promise<void> {
    const slug = parameterize(name)
    if ((await idOf("materials", slug)) !== null) return
    const columns = { shortname, category, position: ProgramOrder.rank(slug) }
    await this.#create("materials", "matière", name, () => insertSlugged("materials", name, columns))
  }

  /**
   * Les trois insertions du barème (ADR-0058) en une transaction : toutes ou aucune. Un nombre posé par l'équipe n'est jamais réécrit. Une
   * entrée saisie à l'écran au même instant serait comptée ici : sur-compte possible, jamais d'écriture de plus.
   */
  async #planEntries(): Promise<void> {
    const last = await sql<{ id: number }>`SELECT COALESCE(MAX(id), 0) AS id FROM classroom_plan_entries`.execute(db())
    await transaction(this.#fillPlan, { requiresNew: true })
    const entries = await db()
      .selectFrom("classroom_plan_entries")
      .select("id")
      .where("id", ">", last.rows[0]?.id ?? 0)
      .execute()
    this.#created.planEntries = entries.map((entry) => entry.id)
  }

  /** Un nom sans lettre latine n'a pas de slug : noté comme un nom déjà pris. */
  async #drena(name: string): Promise<void> {
    const slug = Drena.slugFor(name)
    const drenas = new DrenaRepository()
    if (slug !== null && (await drenas.findBySlug({ slug }))) return
    const isCreated = slug !== null && (await drenas.create({ drena: new Drena({ name }) })).ok
    if (isCreated) this.#created.drenas.push(name)
    else this.#created.conflicts.push(`DRENA ${name}`)
  }

  async #step(name: string, run: () => Promise<void>): Promise<void> {
    try {
      await run()
    } catch (error) {
      const { name: kind, message } = error instanceof Error ? error : new Error(String(error))
      const code = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : kind
      this.#created.interruptions.push(`${name} (${code} : ${truncated(message)})`)
    }
  }

  /** Un nom, un nom court ou une position déjà pris par un autre enregistrement est noté, jamais levé. → l'id | null */
  async #create(kind: NamedKind, label: string, name: string, insert: () => Promise<number>): Promise<number | null> {
    try {
      const id = await transaction(insert, { requiresNew: true })
      this.#created[kind].push(name)
      return id
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      this.#created.conflicts.push(`${label} ${name}`)
      return null
    }
  }
}

type Options = { readonly drenas?: string; readonly fillPlan?: () => Promise<void> }

const nothing = (): Created => ({
  levels: [],
  series: [],
  pairs: [],
  materials: [],
  planEntries: [],
  drenas: [],
  conflicts: [],
  interruptions: [],
})

const truncated = (message: string): string => (charLength(message) > MESSAGE_MAX ? `${firstChars(message, MESSAGE_MAX - 3)}...` : message)

const idOf = async (table: "levels" | "series" | "materials", slug: string): Promise<number | null> =>
  (await db().selectFrom(table).select("id").where("slug", "=", slug).executeTakeFirst())?.id ?? null

async function insertSlugged(table: "levels" | "series" | "materials", name: string, columns: Record<string, unknown>): Promise<number> {
  const now = new Date()
  const row = { name, slug: await frozenSlug(table, name), ...columns, created_at: now, updated_at: now }
  return (
    await db()
      .insertInto(table)
      .values(row as never)
      .returning("id")
      .executeTakeFirstOrThrow()
  ).id
}

/** La position du référentiel, ou la première libre après la plus haute si un autre niveau la tient (index unique). */
async function freePosition(position: number): Promise<number> {
  const taken = await db().selectFrom("levels").select("id").where("position", "=", position).executeTakeFirst()
  if (!taken) return position
  const highest = await db()
    .selectFrom("levels")
    .select((eb) => eb.fn.max("position").as("last"))
    .executeTakeFirstOrThrow()
  return (highest.last ?? 0) + 1
}

/** La liste YAML des DRENA : une ligne « - Nom » par DRENA, et des commentaires. */
const readNames = async (path: string): Promise<string[]> =>
  (await readFile(path, "utf8")).split("\n").flatMap((line) => /^- (.+?)\s*$/.exec(line)?.[1] ?? [])

/** db/migrate/20260928140100 : un nombre vaut pour le niveau ; perSeries, pour chaque série liée au niveau ; sinon, par série nommée. */
type PlanCount = number | { readonly perSeries: number } | Readonly<Record<string, number>>
const PLAN: Readonly<Record<"public" | "private", Readonly<Record<string, PlanCount>>>> = {
  public: {
    "6eme": 4,
    "5eme": 4,
    "4eme": 10,
    "3eme": 10,
    "2nde": { perSeries: 6 },
    "1ere": { perSeries: 6 },
    tle: { c: 2, d: 6, a1: 3, a2: 2 },
  },
  private: {
    "6eme": 2,
    "5eme": 2,
    "4eme": 4,
    "3eme": 4,
    "2nde": { perSeries: 3 },
    "1ere": { perSeries: 3 },
    tle: { c: 1, d: 3, a1: 2, a2: 2 },
  },
}

type PlanRow = { type: string; level: string; form: "level" | "per_series" | "named"; series: string | null; count: number }

/** Le barème des classes sur le référentiel en base : seules les entrées absentes. Une autre série de Tle reste sans barème. */
export async function fillClassroomPlanEntries(): Promise<void> {
  const rows = Object.entries(PLAN).flatMap(([type, levels]) =>
    Object.entries(levels).flatMap(([level, count]): PlanRow[] => {
      if (typeof count === "number") return [{ type, level, form: "level", series: null, count }]
      if ("perSeries" in count) return [{ type, level, form: "per_series", series: null, count: count.perSeries }]
      return Object.entries(count).map(([series, named]) => ({ type, level, form: "named", series, count: named }))
    }),
  )
  for (const [form, seriesId, joins] of [
    ["level", sql`NULL::bigint`, sql``],
    ["per_series", sql`ls.series_id`, sql`JOIN level_series ls ON ls.level_id = l.id`],
    ["named", sql`s.id`, sql`JOIN series s ON s.slug = v.series JOIN level_series ls ON ls.level_id = l.id AND ls.series_id = s.id`],
  ] as const)
    await sql`INSERT INTO classroom_plan_entries (school_type, level_id, series_id, count, created_at, updated_at)
      SELECT v.type, l.id, ${seriesId}, v.count, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      FROM json_to_recordset(${JSON.stringify(rows.filter((row) => row.form === form))}::json)
        AS v(type text, level text, series text, count integer)
      JOIN levels l ON l.slug = v.level ${joins}
      ON CONFLICT DO NOTHING`.execute(db())
}
