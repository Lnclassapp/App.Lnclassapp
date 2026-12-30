import { db, isUniqueViolation, sql, transaction } from "@lnclass/db"
import { JoinRequest } from "@lnclass/domain/school/entities/join-request"
import type { JoinRequestRepositoryPort, JoinRequestVia } from "@lnclass/domain/school/ports/join-request-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import { requestHqPass } from "#server/infrastructure/analytics/gateways/hq-pass.ts"

const PENDING = "pending"

export class JoinRequestRepository implements JoinRequestRepositoryPort {
  /**
   * Le plafond tient en concurrence : la ligne de l'école est verrouillée jusqu'à la fin de la transaction du use case, puis
   * on compte et on insère. Point de sauvegarde : une seconde demande du même enseignant ne casse pas la transaction englobante.
   */
  async create(input: { teacherId: number; schoolId: number; at: Date; maxPending: number }): Promise<Result<JoinRequest>> {
    const { teacherId, schoolId, at, maxPending } = input
    try {
      const publicId = await transaction(
        async () => {
          await db().selectFrom("schools").select("id").where("id", "=", schoolId).forUpdate().execute()
          const { pending } = await db()
            .selectFrom("school_join_requests")
            .select((eb) => eb.fn.countAll<number>().as("pending"))
            .where("school_id", "=", schoolId)
            .where("status", "=", PENDING)
            .executeTakeFirstOrThrow()
          if (pending >= maxPending) return null
          const values = { public_id: newPublicId(), teacher_id: teacherId, school_id: schoolId, status: PENDING }
          await db()
            .insertInto("school_join_requests")
            .values({ ...values, created_at: at, updated_at: at })
            .execute()
          return values.public_id
        },
        { requiresNew: true },
      )
      if (publicId === null) return failure("invalid", { base: ["too_many_pending"] })
      return success(toEntity(await requests().where("school_join_requests.public_id", "=", publicId).executeTakeFirstOrThrow()))
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      return failure("conflict")
    }
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<JoinRequest | null> {
    const row = await requests().where("school_join_requests.public_id", "=", publicId).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  async pendingFor({ teacherId }: { teacherId: number }): Promise<JoinRequest | null> {
    const row = await requests()
      .where("school_join_requests.teacher_id", "=", teacherId)
      .where("school_join_requests.status", "=", PENDING)
      .executeTakeFirst()
    return row ? toEntity(row) : null
  }

  /** Le rattachement suit la décision, dans le même point de sauvegarde : un enseignant qui a déjà une école principale l'annule. */
  async approve(input: { id: number; decidedById: number | null; via: JoinRequestVia; at: Date }): Promise<Result> {
    try {
      const approved = await transaction(
        async () => {
          if (!(await decide({ ...input, status: "approved" }))) return false
          const { teacher_id, school_id } = await db()
            .selectFrom("school_join_requests")
            .select(["teacher_id", "school_id"])
            .where("id", "=", input.id)
            .executeTakeFirstOrThrow()
          await db().insertInto("teacher_schools").values({ teacher_id, school_id, primary: true, created_at: input.at }).execute()
          requestHqPass("full")
          return true
        },
        { requiresNew: true },
      )
      return approved ? success() : failure("conflict", { base: ["already_decided"] })
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      // La demande reste en attente : ce n'est pas « déjà traitée » mais « déjà rattaché » (B-014).
      return failure("conflict", { base: ["already_attached"] })
    }
  }

  async reject(input: { id: number; decidedById: number; at: Date }): Promise<Result> {
    const rejected = await decide({ ...input, status: "rejected", via: "team" })
    return rejected ? success() : failure("conflict", { base: ["already_decided"] })
  }
}

type Decision = { id: number; status: "approved" | "rejected"; decidedById: number | null; via: JoinRequestVia; at: Date }

/** UPDATE … WHERE status = 'pending' : une décision concurrente ne touche aucune ligne. */
const decide = async ({ id, status, decidedById, via, at }: Decision): Promise<boolean> => {
  const updated = await db()
    .updateTable("school_join_requests")
    .set({ status, decided_at: at, decided_by_id: decidedById, decided_via: via, updated_at: at })
    .where("id", "=", id)
    .where("status", "=", PENDING)
    .executeTakeFirst()
  return Number(updated.numUpdatedRows) === 1
}

const requests = () =>
  db()
    .selectFrom("school_join_requests")
    .innerJoin("users", "users.id", "school_join_requests.teacher_id")
    .select([
      "school_join_requests.id",
      "school_join_requests.public_id",
      "school_join_requests.teacher_id",
      "school_join_requests.school_id",
      "school_join_requests.status",
      sql<string>`users.first_name || ' ' || users.last_name`.as("teacher_name"),
    ])

type Row = Awaited<ReturnType<ReturnType<typeof requests>["executeTakeFirstOrThrow"]>>

const toEntity = (row: Row): JoinRequest =>
  new JoinRequest({
    id: row.id,
    publicId: row.public_id,
    teacherId: row.teacher_id,
    schoolId: row.school_id,
    status: row.status,
    teacherName: row.teacher_name,
  })
