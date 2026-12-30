import { db, isUniqueViolation, refusingBrokenReference, transaction } from "@lnclass/db"
import { Drena } from "@lnclass/domain/school/entities/drena"
import type { DrenaRepositoryPort, DrenaRow } from "@lnclass/domain/school/ports/drena-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import { requestHqPass } from "#server/infrastructure/analytics/gateways/hq-pass.ts"

const COLUMNS = ["id", "public_id", "slug", "name"] as const
const HAS_SCHOOLS = failure("conflict", { base: ["has_schools"] })
type Row = { id: number; public_id: string; slug: string; name: string }

export class DrenaRepository implements DrenaRepositoryPort {
  async all(): Promise<Drena[]> {
    return (await drenas().orderBy("name").execute()).map(toEntity)
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<Drena | null> {
    const row = await drenas().where("public_id", "=", publicId).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  async findBySlug({ slug }: { slug: string }): Promise<Drena | null> {
    const row = await drenas().where("slug", "=", slug).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  create({ drena }: { drena: Drena }): Promise<Result<Drena>> {
    const name = nameOf(drena)
    return persist(async () => {
      const now = new Date()
      return db()
        .insertInto("drenas")
        .values({ public_id: newPublicId(), name, slug: await freeSlug(name), created_at: now, updated_at: now })
        .returning(COLUMNS)
        .executeTakeFirstOrThrow()
    })
  }

  /** Une DRENA absente lève ; un nom inchangé n'écrit rien, comme record.save!. */
  async update({ drena }: { drena: Drena }): Promise<Result<Drena>> {
    const name = nameOf(drena)
    const current = await drenas()
      .where("id", "=", drena.id ?? 0)
      .executeTakeFirstOrThrow()
    if (current.name === name) return success(toEntity(current))
    const renamed = await persist(() =>
      db()
        .updateTable("drenas")
        .set({ name, updated_at: new Date() })
        .where("id", "=", current.id)
        .returning(COLUMNS)
        .executeTakeFirstOrThrow(),
    )
    if (renamed.ok) requestHqPass("full")
    return renamed
  }

  async delete({ id }: { id: number }): Promise<Result> {
    const school = await db().selectFrom("schools").select("id").where("drena_id", "=", id).limit(1).executeTakeFirst()
    if (school) return HAS_SCHOOLS
    return refusingBrokenReference(HAS_SCHOOLS, async () => {
      await db().deleteFrom("drenas").where("id", "=", id).execute()
      return success()
    })
  }

  async idsBySlug(): Promise<ReadonlyMap<string, number>> {
    const rows = await db().selectFrom("drenas").select(["slug", "id"]).execute()
    return new Map(rows.map((row) => [row.slug, row.id]))
  }

  async takenNames(): Promise<ReadonlySet<string>> {
    const rows = await db().selectFrom("drenas").select("name").execute()
    return new Set(rows.map((row) => row.name))
  }

  /** Slug et public_id arrivent calculés. Une violation d'unicité lève, et le moteur annule le lot. */
  async insertMany({ rows, at }: { rows: readonly DrenaRow[]; at: Date }): Promise<number> {
    if (rows.length === 0) return 0
    const written = await db()
      .insertInto("drenas")
      .values(rows.map(({ publicId, name, slug }) => ({ public_id: publicId, name, slug, created_at: at, updated_at: at })))
      .executeTakeFirst()
    return Number(written.numInsertedOrUpdatedRows ?? 0)
  }
}

const drenas = () => db().selectFrom("drenas").select(COLUMNS)

const nameOf = (drena: Drena): string => {
  if (drena.name === null) throw new RangeError("DRENA sans nom")
  return drena.name
}

/** Slug figé à la création (has_frozen_slug) : pris, il reçoit le premier suffixe libre à partir de 2. */
const freeSlug = async (name: string): Promise<string> => {
  const base = Drena.slugFor(name)
  if (base === null) throw new RangeError("DRENA sans slug : aucun caractère latin dans le nom")
  const isTaken = async (slug: string): Promise<boolean> =>
    (await db().selectFrom("drenas").select("id").where("slug", "=", slug).executeTakeFirst()) !== undefined
  let candidate = base
  for (let suffix = 2; await isTaken(candidate); suffix++) candidate = `${base}-${suffix}`
  return candidate
}

/** Point de sauvegarde : traduit seulement une violation d'index unique, sans casser la transaction du use case. */
const persist = async (write: () => Promise<Row>): Promise<Result<Drena>> => {
  try {
    return success(toEntity(await transaction(write, { requiresNew: true })))
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    return failure("conflict", { name: ["taken"] })
  }
}

const toEntity = (row: Row): Drena => new Drena({ id: row.id, publicId: row.public_id, slug: row.slug, name: row.name })
