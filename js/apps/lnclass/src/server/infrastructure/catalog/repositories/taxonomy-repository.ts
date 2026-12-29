import { db, isForeignKeyViolation, isUniqueViolation, refusingBrokenReference, transaction } from "@lnclass/db"
import { Level } from "@lnclass/domain/catalog/entities/level"
import { Material } from "@lnclass/domain/catalog/entities/material"
import { parameterize } from "@lnclass/domain/catalog/entities/ruby-text"
import { Series } from "@lnclass/domain/catalog/entities/series"
import { TaxonomyLookup } from "@lnclass/domain/catalog/entities/taxonomy-lookup"
import type { TaxonomyRepositoryPort } from "@lnclass/domain/catalog/ports/taxonomy-repository-port"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import { ProgramOrder } from "./program-order.ts"
import { frozenSlug, required } from "./rows.ts"

const LEVEL = ["id", "slug", "name", "position", "cycle"] as const
const SERIES = ["id", "slug", "name"] as const
const MATERIAL = ["id", "slug", "name", "shortname", "category"] as const

const toLevel = (row: { id: number; slug: string; name: string; position: number; cycle: string }) => new Level(row)
const toSeries = (row: { id: number; slug: string; name: string }) => new Series(row)
const toMaterial = (row: { id: number; slug: string; name: string; shortname: string; category: string }) => new Material(row)

export class TaxonomyRepository implements TaxonomyRepositoryPort {
  async levels(): Promise<Level[]> {
    return (await db().selectFrom("levels").select(LEVEL).orderBy("position").execute()).map(toLevel)
  }

  async series(): Promise<Series[]> {
    return (await db().selectFrom("series").select(SERIES).orderBy("name").execute()).map(toSeries)
  }

  async materials(): Promise<Material[]> {
    return (await db().selectFrom("materials").select(MATERIAL).orderBy("name").execute()).map(toMaterial)
  }

  async findLevel({ slug }: { slug: string }): Promise<Level | null> {
    const row = await db().selectFrom("levels").select(LEVEL).where("slug", "=", slug).executeTakeFirst()
    return row ? toLevel(row) : null
  }

  async findSeries({ slug }: { slug: string }): Promise<Series | null> {
    const row = await db().selectFrom("series").select(SERIES).where("slug", "=", slug).executeTakeFirst()
    return row ? toSeries(row) : null
  }

  async findMaterial({ slug }: { slug: string }): Promise<Material | null> {
    const row = await db().selectFrom("materials").select(MATERIAL).where("slug", "=", slug).executeTakeFirst()
    return row ? toMaterial(row) : null
  }

  createLevel({ level }: { level: Level }): Promise<Result<Level>> {
    return persist(["name", "position", "cycle"], async () => {
      const row = { slug: await frozenSlug("levels", level.name), ...levelColumns(level), ...stamps() }
      return toLevel(await db().insertInto("levels").values(row).returning(LEVEL).executeTakeFirstOrThrow())
    })
  }

  async updateLevel({ level }: { level: Level }): Promise<Result<Level>> {
    const current = await db().selectFrom("levels").select(LEVEL).where("id", "=", level.id).executeTakeFirstOrThrow()
    const columns = levelColumns(level)
    if (isSame(current, columns)) return success(toLevel(current))
    return persist(["name", "position", "cycle"], async () => {
      const values = { ...columns, updated_at: new Date() }
      return toLevel(await db().updateTable("levels").set(values).where("id", "=", current.id).returning(LEVEL).executeTakeFirstOrThrow())
    })
  }

  async deleteLevel({ id }: { id: number }): Promise<Result> {
    const used = db().selectNoFrom((eb) => [
      eb
        .or([
          eb.exists(eb.selectFrom("classrooms").select("id").where("level_id", "=", id)),
          eb.exists(eb.selectFrom("courses").select("id").where("level_id", "=", id)),
          eb.exists(eb.selectFrom("level_series").select("id").where("level_id", "=", id)),
        ])
        .as("referenced"),
    ])
    if ((await used.executeTakeFirstOrThrow()).referenced) return REFERENCED
    return refusingBrokenReference(REFERENCED, async () => {
      // Le barème part avec le niveau (ADR-0058) ; il ne retient jamais la suppression.
      await db().deleteFrom("classroom_plan_entries").where("level_id", "=", id).execute()
      await db().deleteFrom("levels").where("id", "=", id).execute()
      return success()
    })
  }

  createSeries({ series }: { series: Series }): Promise<Result<Series>> {
    return persist(["name"], async () => {
      const row = { slug: await frozenSlug("series", series.name), name: series.name, ...stamps() }
      return toSeries(await db().insertInto("series").values(row).returning(SERIES).executeTakeFirstOrThrow())
    })
  }

  async updateSeries({ series }: { series: Series }): Promise<Result<Series>> {
    const current = await db().selectFrom("series").select(SERIES).where("id", "=", series.id).executeTakeFirstOrThrow()
    if (current.name === series.name) return success(toSeries(current))
    return persist(["name"], async () => {
      const values = { name: series.name, updated_at: new Date() }
      return toSeries(await db().updateTable("series").set(values).where("id", "=", current.id).returning(SERIES).executeTakeFirstOrThrow())
    })
  }

  async deleteSeries({ id }: { id: number }): Promise<Result> {
    const used = db().selectNoFrom((eb) => [
      eb
        .or([
          eb.exists(eb.selectFrom("classrooms").select("id").where("series_id", "=", id)),
          eb.exists(eb.selectFrom("courses").select("id").where("series_id", "=", id)),
          eb.exists(eb.selectFrom("level_series").select("id").where("series_id", "=", id)),
        ])
        .as("referenced"),
    ])
    if ((await used.executeTakeFirstOrThrow()).referenced) return REFERENCED
    return refusingBrokenReference(REFERENCED, async () => {
      await db().deleteFrom("classroom_plan_entries").where("series_id", "=", id).execute()
      await db().deleteFrom("series").where("id", "=", id).execute()
      return success()
    })
  }

  /** ADR-0090 §4.2 : une matière du programme reçoit son rang à la création ; une autre n'en a pas. */
  createMaterial({ material }: { material: Material }): Promise<Result<Material>> {
    return persist(["name", "shortname", "category"], async () => {
      const position = ProgramOrder.rank(parameterize(material.name))
      const row = { slug: await frozenSlug("materials", material.name), position, ...materialColumns(material), ...stamps() }
      return toMaterial(await db().insertInto("materials").values(row).returning(MATERIAL).executeTakeFirstOrThrow())
    })
  }

  async updateMaterial({ material }: { material: Material }): Promise<Result<Material>> {
    const current = await db().selectFrom("materials").select(MATERIAL).where("id", "=", material.id).executeTakeFirstOrThrow()
    const columns = materialColumns(material)
    if (isSame(current, columns)) return success(toMaterial(current))
    return persist(["name", "shortname", "category"], async () => {
      const update = db()
        .updateTable("materials")
        .set({ ...columns, updated_at: new Date() })
      return toMaterial(await update.where("id", "=", current.id).returning(MATERIAL).executeTakeFirstOrThrow())
    })
  }

  /** ADR-0103 §4.5 : refusée aussi tant qu'un enseignant la porte, dans l'un de ses établissements. */
  async deleteMaterial({ id }: { id: number }): Promise<Result> {
    const used = db().selectNoFrom((eb) => [
      eb
        .or([
          eb.exists(eb.selectFrom("courses").select("id").where("material_id", "=", id)),
          eb.exists(eb.selectFrom("teacher_school_materials").select("id").where("material_id", "=", id)),
        ])
        .as("referenced"),
    ])
    if ((await used.executeTakeFirstOrThrow()).referenced) return REFERENCED
    return refusingBrokenReference(REFERENCED, async () => {
      await db().deleteFrom("materials").where("id", "=", id).execute()
      return success()
    })
  }

  async link({ levelId, seriesId, at }: { levelId: number; seriesId: number; at: Date }): Promise<Result> {
    try {
      const row = { level_id: levelId, series_id: seriesId, created_at: at }
      await transaction(() => db().insertInto("level_series").values(row).execute(), { requiresNew: true })
      return success()
    } catch (error) {
      // Le niveau ou la série vient d'être supprimé.
      if (isForeignKeyViolation(error)) return failure("not_found")
      if (!isUniqueViolation(error)) throw error
      return failure("conflict", { base: ["already_linked"] })
    }
  }

  /** Refusé tant qu'une classe ou un cours porte le couple. */
  async unlink({ levelId, seriesId }: { levelId: number; seriesId: number }): Promise<Result> {
    const used = db().selectNoFrom((eb) => [
      eb
        .or([
          eb.exists(eb.selectFrom("classrooms").select("id").where("level_id", "=", levelId).where("series_id", "=", seriesId)),
          eb.exists(eb.selectFrom("courses").select("id").where("level_id", "=", levelId).where("series_id", "=", seriesId)),
        ])
        .as("referenced"),
    ])
    if ((await used.executeTakeFirstOrThrow()).referenced) return REFERENCED
    await db().deleteFrom("level_series").where("level_id", "=", levelId).where("series_id", "=", seriesId).execute()
    return success()
  }

  async lookup(): Promise<TaxonomyLookup> {
    const pairs = await db().selectFrom("level_series").select(["level_id", "series_id"]).execute()
    return new TaxonomyLookup({
      levels: await this.levels(),
      series: await this.series(),
      materials: await this.materials(),
      pairs: pairs.map((pair) => [pair.level_id, pair.series_id] as const),
    })
  }
}

const REFERENCED = failure("conflict", { base: ["referenced"] })

const stamps = () => {
  const now = new Date()
  return { created_at: now, updated_at: now }
}
const levelColumns = (level: Level) => ({ name: level.name, position: required(level.position), cycle: required(level.cycle) })
const materialColumns = (material: Material) => ({
  name: material.name,
  shortname: required(material.shortname),
  category: required(material.category),
})
/** Rien de changé, rien d'écrit (record.save!). */
const isSame = (current: Readonly<Record<string, unknown>>, columns: Readonly<Record<string, unknown>>): boolean =>
  Object.entries(columns).every(([column, value]) => current[column] === value)

/** Le point de sauvegarde garde intacte la transaction du use case ; le champ fautif vient du nom de l'index refusé. */
async function persist<Entity>(fields: readonly string[], write: () => Promise<Entity>): Promise<Result<Entity>> {
  try {
    return success(await transaction(write, { requiresNew: true }))
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    const field = fields.find((name) => error.constraint?.endsWith(`_on_${name}`)) ?? "name"
    return failure("conflict", { [field]: ["taken"] })
  }
}
