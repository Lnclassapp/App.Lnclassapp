import { type BillingRelayPointsTable, db, sql, transaction } from "@lnclass/db"
import { CardBatch } from "@lnclass/domain/billing/entities/card-batch"
import { RelayPoint } from "@lnclass/domain/billing/entities/relay-point"
import type { RelayPointRepositoryPort } from "@lnclass/domain/billing/ports/relay-point-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"
import pg from "pg"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"

type Row = Selectable<BillingRelayPointsTable> & { school_ids: number[] }

// RecordNotUnique, InvalidForeignKey, ValueTooLong : les seuls refus de la base traduits en conflict ici.
const REFUSALS = new Set(["23505", "23503", "22001"])

/** Points relais et leurs écoles ; lectures de l'écran : écoles à cocher, lots, école d'un élève. */
export class RelayPointRepository implements RelayPointRepositoryPort {
  async list(): Promise<RelayPoint[]> {
    return (await relayPoints().orderBy("point.name").orderBy("point.id").execute()).map(toRelayPoint)
  }

  async find({ publicId }: { publicId: string }): Promise<RelayPoint | null> {
    const row = await relayPoints().where("point.public_id", "=", publicId).executeTakeFirst()
    return row ? toRelayPoint(row) : null
  }

  async save({ relayPoint, schoolIds }: { relayPoint: RelayPoint; schoolIds: readonly number[] }): Promise<Result<RelayPoint>> {
    const current = relayPoint.id === null ? null : await byId(relayPoint.id)
    try {
      const id = await transaction(
        async () => {
          const written = await write(relayPoint, current)
          await replaceSchools(written, schoolIds)
          return written
        },
        { requiresNew: true },
      )
      return success(toRelayPoint(await byId(id)))
    } catch (error) {
      if (!(error instanceof pg.DatabaseError && REFUSALS.has(error.code ?? ""))) throw error
      errorReporter.report(error, { handled: true, context: { relay_point_public_id: relayPoint.publicId } })
      return failure("conflict", { base: ["write_failed"] })
    }
  }

  /** Comme en Rails, schoolIds ne porte ici que l'école demandée : la jointure filtre aussi les écoles chargées. */
  async forSchool({ schoolId }: { schoolId: number }): Promise<RelayPoint[]> {
    const rows = await db()
      .selectFrom("billing_relay_points as point")
      .innerJoin("billing_relay_point_schools as pair", "pair.relay_point_id", "point.id")
      .where("point.active", "=", true)
      .where("pair.school_id", "=", schoolId)
      .orderBy("point.name")
      .orderBy("point.id")
      .selectAll("point")
      .execute()
    return rows.map((row) => toRelayPoint({ ...row, school_ids: [schoolId] }))
  }

  /** Hors port : les lots d'un point relais, du plus récent au plus ancien, sans leurs cartes. */
  async batchesOf({ relayPointId }: { relayPointId: number }): Promise<CardBatch[]> {
    const rows = await db()
      .selectFrom("billing_card_batches")
      .where("relay_point_id", "=", relayPointId)
      .orderBy("created_at", "desc")
      .orderBy("id", "desc")
      .selectAll()
      .execute()
    return rows.map(
      (row) =>
        new CardBatch({
          id: row.id,
          publicId: row.public_id,
          relayPointId,
          quantity: row.quantity,
          unitPriceXof: row.unit_price_xof,
          validUntil: row.valid_until,
          createdById: row.created_by_id,
          createdAt: row.created_at,
        }),
    )
  }

  /** Hors port : les écoles actives à cocher, « Nom (DRENA) », par nom. */
  async schoolChoices(): Promise<{ label: string; id: number; publicId: string }[]> {
    const rows = await db()
      .selectFrom("schools")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .where("schools.status", "=", "active")
      .orderBy("schools.name")
      .orderBy("schools.id")
      .select(["schools.name", "drenas.name as drena", "schools.id", "schools.public_id"])
      .execute()
    return rows.map(({ name, drena, id, public_id }) => ({ label: `${name} (${drena})`, id, publicId: public_id }))
  }

  /** Hors port : les écoles cochées à l'écran ; un public_id inconnu est écarté. */
  async schoolIds({ publicIds }: { publicIds: readonly string[] }): Promise<number[]> {
    if (publicIds.length === 0) return []
    const rows = await db().selectFrom("schools").where("public_id", "in", publicIds).orderBy("id").select("id").execute()
    return rows.map(({ id }) => id)
  }

  /** Hors port : id → nom des écoles données, par nom. */
  async schoolNames({ schoolIds }: { schoolIds: readonly number[] }): Promise<Map<number, string>> {
    const rows = await db()
      .selectFrom("schools")
      .where(sql<boolean>`id = ANY(${schoolIds}::bigint[])`)
      .orderBy("name")
      .select(["id", "name"])
      .execute()
    return new Map(rows.map(({ id, name }) => [id, name]))
  }

  /** Hors port : l'école de la classe principale active de l'élève à cet instant, ou null (ADR-0126 §4.3). */
  async schoolIdOfStudent({ studentId }: { studentId: number }): Promise<number | null> {
    const row = await db()
      .selectFrom("classroom_students as member")
      .innerJoin("classrooms", "classrooms.id", "member.classroom_id")
      .where("member.student_id", "=", studentId)
      .where("member.primary", "=", true)
      .where("member.left_at", "is", null)
      .where("classrooms.status", "=", "active")
      .select("classrooms.school_id")
      .limit(1)
      .executeTakeFirst()
    return row?.school_id ?? null
  }
}

const relayPoints = () =>
  db()
    .selectFrom("billing_relay_points as point")
    .selectAll("point")
    .select(
      sql<number[]>`ARRAY(SELECT school_id FROM billing_relay_point_schools WHERE relay_point_id = point.id ORDER BY school_id)`.as(
        "school_ids",
      ),
    )

const byId = (id: number): Promise<Row> => relayPoints().where("point.id", "=", id).executeTakeFirstOrThrow()

/** Les colonnes sont NOT NULL : un champ absent lève, comme en base. */
function required(value: string | null): string {
  if (value === null) throw new TypeError("un point relais a un nom, un lieu et un téléphone")
  return value
}

/** Comme update! : sans changement, rien n'est écrit et updated_at ne bouge pas. */
async function write(point: RelayPoint, current: Row | null): Promise<number> {
  const { active } = point
  const [name, location, phone] = [required(point.name), required(point.location), required(point.phone)]
  const now = new Date()
  if (current === null) {
    const { id } = await db()
      .insertInto("billing_relay_points")
      .values({ public_id: newPublicId(), name, location, phone, active, created_at: now, updated_at: now })
      .returning("id")
      .executeTakeFirstOrThrow()
    return id
  }
  if (current.name !== name || current.location !== location || current.phone !== phone || current.active !== active)
    await db()
      .updateTable("billing_relay_points")
      .set({ name, location, phone, active, updated_at: now })
      .where("id", "=", current.id)
      .execute()
  return current.id
}

/** Une école inconnue est ignorée ; une paire déjà là garde sa ligne. */
async function replaceSchools(relayPointId: number, schoolIds: readonly number[]): Promise<void> {
  await sql`DELETE FROM billing_relay_point_schools WHERE relay_point_id = ${relayPointId}
    AND school_id NOT IN (SELECT id FROM schools WHERE id = ANY(${schoolIds}::bigint[]))`.execute(db())
  await sql`INSERT INTO billing_relay_point_schools (relay_point_id, school_id)
    SELECT ${relayPointId}, id FROM schools WHERE id = ANY(${schoolIds}::bigint[])
    AND id NOT IN (SELECT school_id FROM billing_relay_point_schools WHERE relay_point_id = ${relayPointId})`.execute(db())
}

const toRelayPoint = (row: Row): RelayPoint =>
  new RelayPoint({
    id: row.id,
    publicId: row.public_id,
    name: row.name,
    location: row.location,
    phone: row.phone,
    active: row.active,
    schoolIds: row.school_ids,
  })
