import { db, isForeignKeyViolation, isUniqueViolation, refusingBrokenReference, type SchoolsTable, sql, transaction } from "@lnclass/db"
import type { SchoolSelection } from "@lnclass/domain/school/dtos/school-selection"
import { RegenerationCandidate } from "@lnclass/domain/school/entities/regeneration-candidate"
import { School } from "@lnclass/domain/school/entities/school"
import type { Inserted, SchoolCodeRow, SchoolRepositoryPort, SchoolRow } from "@lnclass/domain/school/ports/school-repository-port"
import { NaturalKey } from "@lnclass/domain/shared/natural-key"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"
import { requestHqPass } from "#server/infrastructure/analytics/gateways/hq-pass.ts"
import { regenerationSelection } from "./school-scope.ts"

const NATIONAL_CODE_INDEX = "index_schools_on_national_code"
const INSERTED_COLUMNS = ["id", "public_id", "drena_id", "name", "school_type", "cycle"] as const
const GENERATION_STATUSES = ["active", "draft"]
const REFERENCED = failure("conflict", { base: ["referenced"] })
const ALREADY_ATTACHED = { base: ["already_attached"] }

export class SchoolRepository implements SchoolRepositoryPort {
  async findByPublicId({ publicId }: { publicId: string }): Promise<School | null> {
    return orNull(await schools().where("public_id", "=", publicId).executeTakeFirst())
  }

  async findById({ id }: { id: number }): Promise<School | null> {
    return orNull(await schools().where("id", "=", id).executeTakeFirst())
  }

  async findBySchoolCode({ schoolCode }: { schoolCode: string }): Promise<School | null> {
    return orNull(await schools().where("school_code", "=", schoolCode).executeTakeFirst())
  }

  async takenNationalCodes(): Promise<Set<string>> {
    const rows = await db().selectFrom("schools").select("national_code").where("national_code", "is not", null).execute()
    return new Set(rows.flatMap((row) => row.national_code ?? []))
  }

  create({ school }: { school: School }): Promise<Result<School>> {
    const { schoolCode } = school
    if (schoolCode === null) throw new RangeError("établissement sans code")
    const now = new Date()
    const values = { ...attributesOf(school), public_id: newPublicId(), school_code: schoolCode, created_at: now, updated_at: now }
    return persist(() => db().insertInto("schools").values(values).returningAll().executeTakeFirstOrThrow())
  }

  /** Un établissement absent lève ; des valeurs inchangées n'écrivent rien, comme record.save!. */
  async update({ school }: { school: School }): Promise<Result<School>> {
    const current = await schools()
      .where("id", "=", school.id ?? 0)
      .executeTakeFirstOrThrow()
    const attributes = attributesOf(school)
    const changed = (Object.keys(attributes) as (keyof typeof attributes)[]).some((key) => attributes[key] !== current[key])
    if (!changed) return success(toEntity(current))
    const updated = await persist(() => updateSchool(current.id, { ...attributes, updated_at: new Date() }))
    if (updated.ok) requestHqPass("full")
    return updated
  }

  /**
   * Les classes partent avec l'école, pourvu qu'aucune ne soit utilisée ; appelé dans la transaction du use case. Tout part ou rien :
   * une référence arrivée au même instant, ou absente de la liste d'`isReferenced`, est refusée par sa clé étrangère.
   */
  async deleteIfUnreferenced({ id }: { id: number }): Promise<Result> {
    if (await isReferenced(id)) return REFERENCED
    return refusingBrokenReference(REFERENCED, async () => {
      await db().deleteFrom("classrooms").where("school_id", "=", id).execute()
      // Les matières d'un enseignant parti de lui-même (ADR-0103) ne sont pas un historique : elles partent avec lui.
      await db().deleteFrom("teacher_school_materials").where("school_id", "=", id).execute()
      const { numDeletedRows } = await db().deleteFrom("schools").where("id", "=", id).executeTakeFirst()
      if (numDeletedRows > 0n) requestHqPass("full")
      return success()
    })
  }

  async existingKeys({ drenaIds }: { drenaIds: readonly number[] }): Promise<readonly (readonly [number, string])[]> {
    if (drenaIds.length === 0) return []
    const rows = await db().selectFrom("schools").select(["drena_id", "name"]).where("drena_id", "in", drenaIds).execute()
    return rows.map((row) => [row.drena_id, NaturalKey.normalize(row.name)] as const)
  }

  /** Un doublon lève, et le moteur rejoue le lot élément par élément. */
  async insertMany({ rows, at }: { rows: readonly SchoolRow[]; at: Date }): Promise<Inserted[]> {
    if (rows.length === 0) return []
    const values = rows.map((row) => ({
      public_id: row.publicId,
      drena_id: row.drenaId,
      name: row.name,
      sigle: row.sigle,
      school_type: row.schoolType,
      cycle: row.cycle,
      status: row.status,
      national_code: row.nationalCode,
      school_code: row.schoolCode,
      created_at: at,
      updated_at: at,
    }))
    return (await db().insertInto("schools").values(values).returning(INSERTED_COLUMNS).execute()).map(toInserted)
  }

  async takenSchoolCodes(): Promise<Set<string>> {
    const rows = await db().selectFrom("schools").select("school_code").execute()
    return new Set(rows.map((row) => row.school_code))
  }

  /** Point de sauvegarde : un code déjà pris (index unique) devient conflict sans casser la transaction du use case. */
  async replaceSchoolCode({ id, schoolCode, at }: { id: number; schoolCode: string; at: Date }): Promise<Result<School>> {
    try {
      const changes = { school_code: schoolCode, school_code_rotated_at: at, updated_at: new Date() }
      return success(toEntity(await transaction(() => updateSchool(id, changes), { requiresNew: true })))
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      return failure("conflict")
    }
  }

  /** ADR-0096 §4.5 : la sélection est celle de la liste (listFiltered), bornée au lancement. */
  async countForCodeRegeneration(input: { selection: SchoolSelection; createdBefore: Date }): Promise<number> {
    const { count } = await regenerationScope(input)
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .executeTakeFirstOrThrow()
    return count
  }

  async codeRegenerationBatch(input: {
    selection: SchoolSelection
    createdBefore: Date
    afterId: number
    limit: number
  }): Promise<RegenerationCandidate[]> {
    const rows = await regenerationScope(input)
      .select(["id", "public_id", "name", "school_code_rotated_at"])
      .where("id", ">", input.afterId)
      .orderBy("id")
      .limit(input.limit)
      .execute()
    return rows.map(
      (row) =>
        new RegenerationCandidate({
          id: row.id,
          publicId: row.public_id,
          label: row.name,
          schoolId: row.id,
          rotatedAt: row.school_code_rotated_at,
        }),
    )
  }

  /**
   * Un seul UPDATE ; la garde « inchangé depuis » est dans la requête, sous le verrou de ligne : un « Régénérer le code »
   * concurrent passe avant (et la ligne est écartée) ou après. Un code pris lève : l'appelant écrit dans TransactionPort.attempt.
   */
  async replaceSchoolCodes(input: { rows: readonly SchoolCodeRow[]; at: Date; unchangedSince: Date }): Promise<number[]> {
    const { rows, at, unchangedSince } = input
    if (rows.length === 0) return []
    const values = sql.join(rows.map((row) => sql`(${row.id}::bigint, ${row.schoolCode})`))
    const written = await sql<{ id: number }>`
      UPDATE schools SET school_code = v.code, school_code_rotated_at = ${at}, updated_at = ${at}
      FROM (VALUES ${values}) AS v(id, code)
      WHERE schools.id = v.id AND (schools.school_code_rotated_at IS NULL OR schools.school_code_rotated_at < ${unchangedSince})
      RETURNING schools.id`.execute(db())
    return written.rows.map((row) => row.id)
  }

  /** Lecture par clé, sans OFFSET ; NOT EXISTS sur l'index (school_id, school_year, name) des classes. */
  async withoutClassrooms({ schoolYear, afterId, limit }: { schoolYear: string; afterId: number; limit: number }): Promise<Inserted[]> {
    const rows = await db()
      .selectFrom("schools")
      .select(INSERTED_COLUMNS)
      .where("status", "in", GENERATION_STATUSES)
      .where("id", ">", afterId)
      .where((eb) => {
        const classrooms = eb.selectFrom("classrooms").select("classrooms.id").where("school_year", "=", schoolYear)
        return eb.not(eb.exists(classrooms.whereRef("classrooms.school_id", "=", "schools.id")))
      })
      .orderBy("id")
      .limit(limit)
      .execute()
    return rows.map(toInserted)
  }

  async firstCycleAfter({ afterId, limit }: { afterId: number; limit: number }): Promise<School[]> {
    const rows = await schools()
      .where("cycle", "=", "first")
      .where("status", "in", GENERATION_STATUSES)
      .where("id", ">", afterId)
      .orderBy("id")
      .limit(limit)
      .execute()
    return rows.map(toEntity)
  }

  /** Point de sauvegarde : traduit seulement une violation d'index unique, sans casser la transaction du use case. */
  async attachTeacher(input: { teacherId: number; schoolId: number; primary: boolean; at: Date }): Promise<Result> {
    try {
      await transaction(() => this.insertAttachment(input), { requiresNew: true })
      return success()
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      return failure("conflict")
    }
  }

  /**
   * Verrou de la ligne users (ADR-0094 §4.5) : deux « Rejoindre » simultanés du même enseignant se sérialisent, le second
   * compte la ligne du premier ; le principal se décide sous le verrou, jamais avant. Un doublon venu d'un chemin sans verrou
   * (index unique) devient conflict.
   */
  async attachTeacherWithinCap(input: { teacherId: number; schoolId: number; cap: number; at: Date }): Promise<Result<boolean>> {
    const { teacherId, schoolId, cap, at } = input
    const attach = async (): Promise<Result<boolean>> => {
      await this.lockTeacher({ teacherId })
      const attached = await attachments(teacherId).select("school_id").execute()
      if (attached.some((row) => row.school_id === schoolId)) return failure("conflict", ALREADY_ATTACHED)
      if (attached.length >= cap) return failure("conflict", { base: ["schools_limit"] })
      const primary = attached.length === 0
      await this.insertAttachment({ teacherId, schoolId, primary, at })
      return success(primary)
    }
    try {
      return await transaction(attach, { requiresNew: true })
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      return failure("conflict", ALREADY_ATTACHED)
    }
  }

  async lockTeacher({ teacherId }: { teacherId: number }): Promise<void> {
    await db().selectFrom("users").select("id").where("id", "=", teacherId).forUpdate().execute()
  }

  async primarySchoolIdFor({ teacherId }: { teacherId: number }): Promise<number | null> {
    const row = await attachments(teacherId).select("school_id").where("primary", "=", true).executeTakeFirst()
    return row?.school_id ?? null
  }

  async schoolIdsFor({ teacherId }: { teacherId: number }): Promise<number[]> {
    const rows = await attachments(teacherId).select("school_id").orderBy("primary", "desc").orderBy("created_at").orderBy("id").execute()
    return rows.map((row) => row.school_id)
  }

  /** Le nombre de lignes marquées est lu : la plus ancienne supprimée entre-temps, rien n'est promu et null le dit. */
  async promotePrimary({ teacherId }: { teacherId: number }): Promise<number | null> {
    const current = await this.primarySchoolIdFor({ teacherId })
    if (current !== null) return current
    const oldest = await attachments(teacherId).select(["id", "school_id"]).orderBy("created_at").orderBy("id").limit(1).executeTakeFirst()
    if (!oldest) return null
    const marked = await db().updateTable("teacher_schools").set({ primary: true }).where("id", "=", oldest.id).executeTakeFirst()
    if (marked.numUpdatedRows === 0n) return null
    requestHqPass("full")
    return oldest.school_id
  }

  async detachTeacher({ teacherId, schoolId }: { teacherId: number; schoolId: number }): Promise<number> {
    const deleted = await db()
      .deleteFrom("teacher_schools")
      .where("teacher_id", "=", teacherId)
      .where("school_id", "=", schoolId)
      .executeTakeFirst()
    if (deleted.numDeletedRows > 0n) requestHqPass("full")
    return Number(deleted.numDeletedRows)
  }

  protected async insertAttachment(input: { teacherId: number; schoolId: number; primary: boolean; at: Date }): Promise<void> {
    await db()
      .insertInto("teacher_schools")
      .values({ teacher_id: input.teacherId, school_id: input.schoolId, primary: input.primary, created_at: input.at })
      .execute()
    requestHqPass("full")
  }
}

const schools = () => db().selectFrom("schools").selectAll()
const attachments = (teacherId: number) => db().selectFrom("teacher_schools").where("teacher_id", "=", teacherId)

const regenerationScope = ({ selection, createdBefore }: { selection: SchoolSelection; createdBefore: Date }) =>
  db().selectFrom("schools").where(regenerationSelection(selection)).where("created_at", "<=", createdBefore)

const updateSchool = (id: number, changes: Partial<Omit<Selectable<SchoolsTable>, "id">>) =>
  db().updateTable("schools").set(changes).where("id", "=", id).returningAll().executeTakeFirstOrThrow()

/**
 * Une demande d'enseignant (même décidée) ou un parrainage le référencent (ADR-0063) : l'historique reste. Comme le personnel
 * de direction (même archivé), les départs d'enseignants et les annonces : leurs clés étrangères sont en restrict.
 */
const isReferenced = async (schoolId: number): Promise<boolean> => {
  const referenced = await sql<{ referenced: boolean }>`
    SELECT EXISTS (SELECT 1 FROM teacher_schools WHERE school_id = ${schoolId})
      OR EXISTS (SELECT 1 FROM invitations WHERE school_id = ${schoolId})
      OR EXISTS (SELECT 1 FROM school_join_requests WHERE school_id = ${schoolId})
      OR EXISTS (SELECT 1 FROM referrals WHERE school_id = ${schoolId})
      OR EXISTS (SELECT 1 FROM school_staffs WHERE school_id = ${schoolId})
      OR EXISTS (SELECT 1 FROM teacher_school_departures WHERE school_id = ${schoolId})
      OR EXISTS (SELECT 1 FROM messages WHERE school_id = ${schoolId})
      OR EXISTS (SELECT 1 FROM classrooms c WHERE c.school_id = ${schoolId} AND (
        EXISTS (SELECT 1 FROM classroom_students WHERE classroom_id = c.id)
        OR EXISTS (SELECT 1 FROM teacher_classrooms WHERE classroom_id = c.id)
        OR EXISTS (SELECT 1 FROM classroom_assignments WHERE classroom_id = c.id))) AS referenced`.execute(db())
  return referenced.rows[0]?.referenced === true
}

const attributesOf = (school: School) => {
  const { drenaId, name, schoolType, cycle } = school
  if (drenaId === null || name === null || schoolType === null || cycle === null) throw new RangeError("établissement incomplet")
  return {
    drena_id: drenaId,
    name,
    sigle: school.sigle,
    school_type: schoolType,
    cycle,
    status: school.status,
    national_code: school.nationalCode,
  }
}

/** Point de sauvegarde. L'index nommé dit lequel est pris : le code national (ADR-0063), sinon le nom dans la DRENA. */
const persist = async (write: () => Promise<Selectable<SchoolsTable>>): Promise<Result<School>> => {
  try {
    return success(toEntity(await transaction(write, { requiresNew: true })))
  } catch (error) {
    // La DRENA vient d'être supprimée : la même réponse que pour une DRENA inconnue.
    if (isForeignKeyViolation(error)) return failure("invalid", { drena_public_id: ["inclusion"] })
    if (!isUniqueViolation(error)) throw error
    return failure("conflict", { [error.constraint === NATIONAL_CODE_INDEX ? "national_code" : "name"]: ["taken"] })
  }
}

const orNull = (row: Selectable<SchoolsTable> | undefined): School | null => (row ? toEntity(row) : null)

const toEntity = (row: Selectable<SchoolsTable>): School =>
  new School({
    id: row.id,
    publicId: row.public_id,
    drenaId: row.drena_id,
    name: row.name,
    sigle: row.sigle,
    schoolType: row.school_type,
    cycle: row.cycle,
    status: row.status,
    schoolCode: row.school_code,
    nationalCode: row.national_code,
  })

const toInserted = (row: Pick<Selectable<SchoolsTable>, (typeof INSERTED_COLUMNS)[number]>): Inserted => ({
  id: row.id,
  publicId: row.public_id,
  drenaId: row.drena_id,
  name: row.name,
  schoolType: row.school_type,
  cycle: row.cycle,
})
