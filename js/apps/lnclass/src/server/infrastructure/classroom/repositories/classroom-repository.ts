import { type ClassroomsTable, db, isUniqueViolation, refusingBrokenReference, sql, transaction } from "@lnclass/db"
import { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import { JoinCode } from "@lnclass/domain/classroom/entities/join-code"
import type {
  ClassroomRepositoryPort,
  GeneratedClassroomRow,
  LinkAndCode,
  SettingsChange,
} from "@lnclass/domain/classroom/ports/classroom-repository-port"
import type { SchoolSelection } from "@lnclass/domain/school/dtos/school-selection"
import { RegenerationCandidate } from "@lnclass/domain/school/entities/regeneration-candidate"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"
import { requestHqPass } from "#server/infrastructure/analytics/gateways/hq-pass.ts"
import { linkRegeneration } from "./link-regeneration.ts"

type ClassroomRow = Selectable<ClassroomsTable>

/** Le jeton du lien est toujours tiré par la base, comme à la création : une seule source de sa forme (ADR-0085 §4.1). */
const LINK_TOKEN = sql<string>`substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)`
const NAME_INDEX = "index_classrooms_on_school_id_and_school_year_and_name"
// Le code (six caractères, 31 symboles) est tiré par la base : deux classes peuvent tirer le même (~0,8 par génération de
// 38 500 classes). Cette collision seule est retentée, avec un nouveau tirage, un nombre borné de fois.
const JOIN_CODE_INDEX = "index_classrooms_on_join_code"
export const JOIN_CODE_ATTEMPTS = 3
/** ADR-0059 : ce qui fait qu'une classe a servi, dans l'ordre où la raison est donnée. */
const USAGES = [
  ["has_students", "classroom_students"],
  ["has_teachers", "teacher_classrooms"],
  ["has_assignments", "classroom_assignments"],
] as const

async function toEntity(row: ClassroomRow): Promise<Classroom> {
  const members = await db()
    .selectNoFrom((eb) => [
      sql<number[]>`ARRAY(SELECT teacher_id FROM teacher_classrooms WHERE classroom_id = ${row.id})`.as("teacher_ids"),
      eb
        .selectFrom("classroom_students")
        .select((count) => count.fn.countAll<number>().as("count"))
        .where("classroom_id", "=", row.id)
        .where("left_at", "is", null)
        .as("active_students_count"),
    ])
    .executeTakeFirstOrThrow()
  return new Classroom({
    id: row.id,
    publicId: row.public_id,
    schoolId: row.school_id,
    levelId: row.level_id,
    seriesId: row.series_id,
    schoolYear: row.school_year,
    linkToken: row.link_token,
    joinCode: row.join_code,
    name: row.name,
    status: row.status as Classroom["status"],
    archivedAt: row.archived_at,
    maxStudents: row.max_students,
    teacherIds: members.teacher_ids,
    activeStudentsCount: Number(members.active_students_count),
  })
}

/**
 * Point de sauvegarde : l'échec d'un essai n'abîme pas la transaction de l'appelant. Le nom pris et le jeton du lien montent au
 * premier essai ; le code monte après JOIN_CODE_ATTEMPTS essais.
 */
async function retryingJoinCodeCollision<T>(write: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await transaction(write, { requiresNew: true })
    } catch (error) {
      const collision = isUniqueViolation(error) && error.constraint === JOIN_CODE_INDEX
      if (!collision || attempt >= JOIN_CODE_ATTEMPTS) throw error
    }
  }
}

const lockById = (id: number): Promise<ClassroomRow | undefined> =>
  db().selectFrom("classrooms").selectAll().where("id", "=", id).forUpdate().executeTakeFirst()

/** Les classes : jeton du lien (un par un, en masse), code, verrou, génération en masse, retrait d'une classe vide, nom et plafond. */
export class ClassroomRepository implements ClassroomRepositoryPort {
  async findByPublicId({ publicId }: { publicId: string }): Promise<Classroom | null> {
    const row = await db().selectFrom("classrooms").selectAll().where("public_id", "=", publicId).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  async lockByPublicId({ publicId }: { publicId: string }): Promise<Classroom | null> {
    const row = await db().selectFrom("classrooms").selectAll().where("public_id", "=", publicId).forUpdate().executeTakeFirst()
    return row ? toEntity(row) : null
  }

  async lockByLinkToken({ token }: { token: string }): Promise<Classroom | null> {
    if (!token) return null
    const row = await db().selectFrom("classrooms").selectAll().where("link_token", "=", token).forUpdate().executeTakeFirst()
    return row ? toEntity(row) : null
  }

  /** ADR-0109 §4 : le code est cherché tel quel, en minuscules ; un code mal formé ne touche pas la base. */
  async findByJoinCode({ code }: { code: string }): Promise<Classroom | null> {
    if (!JoinCode.isValid(code)) return null
    const row = await db().selectFrom("classrooms").selectAll().where("join_code", "=", code).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  /**
   * ADR-0109 §4.3 : un seul UPDATE pose le jeton (tiré par la base) et le code (tiré par le domaine, libre au moment du tirage ;
   * l'index unique tranche une course). Une collision du code est retentée avec un nouveau tirage, comme à la création (B-020).
   */
  async regenerateLinkAndCode({ id }: { id: number }): Promise<LinkAndCode> {
    const now = new Date()
    const row = await retryingJoinCodeCollision(async () => {
      const code = await JoinCode.generateFree(async (drawn) => {
        const taken = await db().selectFrom("classrooms").select("id").where("join_code", "=", drawn).executeTakeFirst()
        return taken !== undefined
      })
      return db()
        .updateTable("classrooms")
        .set({ link_token: LINK_TOKEN, link_token_rotated_at: now, join_code: code, updated_at: now })
        .where("id", "=", id)
        .returning(["link_token", "join_code"])
        .executeTakeFirstOrThrow()
    })
    return { linkToken: row.link_token, joinCode: row.join_code }
  }

  /** La date du changement sert de garde au geste de masse, qui ne change pas de nouveau ce lien (ADR-0096). */
  async rotateLinkToken({ id }: { id: number }): Promise<string> {
    const now = new Date()
    const row = await db()
      .updateTable("classrooms")
      .set({ link_token: LINK_TOKEN, link_token_rotated_at: now, updated_at: now })
      .where("id", "=", id)
      .returning("link_token")
      .executeTakeFirstOrThrow()
    return row.link_token
  }

  /** ADR-0096 §4.4 : les classes actives des établissements de la sélection de la liste, bornées au lancement. */
  async countForLinkRegeneration(input: { selection: SchoolSelection; schoolYear: string | null; createdBefore: Date }): Promise<number> {
    const row = await linkRegeneration(input)
      .where("classrooms.created_at", "<=", input.createdBefore)
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .executeTakeFirstOrThrow()
    return Number(row.count)
  }

  async linkRegenerationBatch(input: {
    selection: SchoolSelection
    schoolYear: string | null
    createdBefore: Date
    afterId: number
    limit: number
  }): Promise<RegenerationCandidate[]> {
    const rows = await linkRegeneration(input)
      .where("classrooms.created_at", "<=", input.createdBefore)
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .select(["classrooms.id", "classrooms.public_id", "schools.name as school_name", "classrooms.name"])
      .select(["classrooms.school_id", "classrooms.link_token_rotated_at"])
      .where("classrooms.id", ">", input.afterId)
      .orderBy("classrooms.id")
      .limit(input.limit)
      .execute()
    return rows.map(
      (row) =>
        new RegenerationCandidate({
          id: row.id,
          publicId: row.public_id,
          label: `${row.school_name} · ${row.name}`,
          schoolId: row.school_id,
          rotatedAt: row.link_token_rotated_at,
        }),
    )
  }

  /**
   * Un seul UPDATE ; la garde « active et inchangée depuis » est dans la requête, sous le verrou de ligne de l'UPDATE (le même
   * que « Changer le lien » et l'adhésion d'un élève). Un jeton pris lève.
   */
  async rotateLinkTokens({ ids, at, unchangedSince }: { ids: readonly number[]; at: Date; unchangedSince: Date }): Promise<number[]> {
    if (ids.length === 0) return []
    const rows = await db()
      .updateTable("classrooms")
      .set({ link_token: LINK_TOKEN, link_token_rotated_at: at, updated_at: at })
      .where("id", "in", ids)
      .where("status", "=", "active")
      .where((eb) => eb.or([eb("link_token_rotated_at", "is", null), eb("link_token_rotated_at", "<", unchangedSince)]))
      .returning("id")
      .execute()
    return rows.map((row) => row.id)
  }

  async create({ classroom }: { classroom: Classroom }): Promise<Result<Classroom>> {
    const now = new Date()
    try {
      const row = await retryingJoinCodeCollision(() =>
        db()
          .insertInto("classrooms")
          .values({
            school_id: classroom.schoolId,
            level_id: classroom.levelId,
            series_id: classroom.seriesId,
            school_year: classroom.schoolYear,
            name: classroom.name,
            max_students: classroom.maxStudents,
            status: classroom.status,
            public_id: newPublicId(),
            created_at: now,
            updated_at: now,
          })
          .returningAll()
          .executeTakeFirstOrThrow(),
      )
      requestHqPass("full")
      return success(await toEntity(row))
    } catch (error) {
      // Une collision du jeton du lien, ou du code au-delà des essais, n'est pas un nom pris : elle monte, bruyante.
      if (isUniqueViolation(error) && error.constraint === NAME_INDEX) return failure("conflict", { name: ["taken"] })
      throw error
    }
  }

  /**
   * Un nom déjà pris lève, et le moteur d'import rejoue élément par élément. Une collision du code est retentée ici, sur tout le
   * lot : la base retire un code pour chaque ligne. Le lot part en un seul paramètre jsonb : une ligne par valeur dépasserait
   * les 65 535 paramètres d'une requête.
   */
  async insertGenerated({ rows, at }: { rows: readonly GeneratedClassroomRow[]; at: Date }): Promise<number> {
    if (rows.length === 0) return 0
    const { numAffectedRows } = await retryingJoinCodeCollision(() =>
      sql`
        INSERT INTO classrooms (public_id, school_id, school_year, name, level_id, series_id, created_at, updated_at)
        SELECT "publicId", "schoolId", "schoolYear", name, "levelId", "seriesId", ${at}::timestamp, ${at}::timestamp
        FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
          AS r("publicId" text, "schoolId" bigint, "schoolYear" text, name text, "levelId" bigint, "seriesId" bigint)
      `.execute(db()),
    )
    requestHqPass("full")
    return Number(numAffectedRows)
  }

  async namesIn({ schoolId, schoolYear }: { schoolId: number; schoolYear: string }): Promise<Set<string>> {
    const rows = await db()
      .selectFrom("classrooms")
      .select("name")
      .where("school_id", "=", schoolId)
      .where("school_year", "=", schoolYear)
      .execute()
    return new Set(rows.map((row) => row.name))
  }

  async namesInLevel(input: { schoolId: number; schoolYear: string; levelId: number; seriesId: number | null }): Promise<string[]> {
    const rows = await db()
      .selectFrom("classrooms")
      .select("name")
      .where("school_id", "=", input.schoolId)
      .where("school_year", "=", input.schoolYear)
      .where("level_id", "=", input.levelId)
      .where("series_id", "is not distinct from", input.seriesId)
      .where("status", "=", "active")
      .execute()
    return rows.map((row) => row.name)
  }

  /**
   * Le verrou est celui que prend l'adhésion d'un élève (lockByPublicId, lockByLinkToken) : un élève ne rejoint pas une classe
   * en cours de retrait. Les clés étrangères refuseraient de toute façon ; on nomme la raison avant.
   */
  async deleteIfUnused({ id }: { id: number }): Promise<Result> {
    if (!(await lockById(id))) return failure("not_found")
    for (const [reason, table] of USAGES) {
      const used = await db().selectFrom(table).select("id").where("classroom_id", "=", id).limit(1).executeTakeFirst()
      if (used) return failure("conflict", { base: [reason] })
    }
    // Une annonce, une inscription par le lien ou la salle d'étude la retient aussi : même refus que pour ses élèves.
    return refusingBrokenReference(failure("conflict", { base: ["has_students"] }), async () => {
      await db().deleteFrom("classrooms").where("id", "=", id).execute()
      requestHqPass("full")
      return success()
    })
  }

  /** ADR-0088 : une seule écriture pose le statut et la date, comme l'exige la contrainte « archived_at ⇔ archived ». */
  async archive({ id, at }: { id: number; at: Date }): Promise<Result<Classroom>> {
    const row = await lockById(id)
    if (!row) return failure("not_found")
    if (row.status === "archived") return failure("conflict", { base: ["already_archived"] })
    return success(await this.#write(id, { status: "archived", archived_at: at, updated_at: at }))
  }

  async restore({ id, at }: { id: number; at: Date }): Promise<Result<Classroom>> {
    const row = await lockById(id)
    if (!row) return failure("not_found")
    if (row.status === "active") return failure("conflict", { base: ["not_archived"] })
    return success(await this.#write(id, { status: "active", archived_at: null, updated_at: at }))
  }

  /**
   * ADR-0098 : le verrou est celui de l'adhésion d'un élève ; l'effectif lu dessous ne bouge plus avant l'écriture. Point de
   * sauvegarde : un nom pris (archivées comprises) ne casse pas la transaction.
   */
  async updateSettings(input: { id: number; name: string; maxStudents: number }): Promise<Result<SettingsChange>> {
    const row = await lockById(input.id)
    if (!row) return failure("not_found")
    if (row.status === "archived") return failure("conflict", { base: ["archived"] })

    const before = await toEntity(row)
    const count = before.activeStudentsCount
    if (input.maxStudents < count) return failure("conflict", { max_students: [{ code: "below_headcount", count }] })
    // Rien de changé : comme ActiveRecord, aucune écriture, updated_at compris.
    if (row.name === input.name && row.max_students === input.maxStudents) return success({ before, after: before })
    try {
      const after = await transaction(
        () => this.#write(input.id, { name: input.name, max_students: input.maxStudents, updated_at: new Date() }),
        { requiresNew: true },
      )
      return success({ before, after })
    } catch (error) {
      if (isUniqueViolation(error)) return failure("conflict", { suffix: ["taken"] })
      throw error
    }
  }

  async archiveLevel(input: { schoolId: number; schoolYear: string; levelId: number; at: Date }): Promise<number> {
    const { numUpdatedRows } = await db()
      .updateTable("classrooms")
      .set({ status: "archived", archived_at: input.at, updated_at: input.at })
      .where("school_id", "=", input.schoolId)
      .where("school_year", "=", input.schoolYear)
      .where("level_id", "=", input.levelId)
      .where("status", "=", "active")
      .executeTakeFirst()
    if (numUpdatedRows > 0n) requestHqPass("full")
    return Number(numUpdatedRows)
  }

  async #write(id: number, values: Partial<Omit<ClassroomRow, "id">>): Promise<Classroom> {
    const row = await db().updateTable("classrooms").set(values).where("id", "=", id).returningAll().executeTakeFirstOrThrow()
    requestHqPass("full")
    return toEntity(row)
  }
}
