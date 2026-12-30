import { type DB, db, refusingBrokenReference, transaction } from "@lnclass/db"
import { FollowUp } from "@lnclass/domain/crm/entities/follow-up"
import type { FollowUpRepositoryPort } from "@lnclass/domain/crm/ports/follow-up-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"

/** Relances d'une école : créées ouvertes, faites une seule fois, réassignables. */
export class FollowUpRepository implements FollowUpRepositoryPort {
  /** Un identifiant public inconnu (ou d'une autre école) est refusé : jamais un lien nul en silence. */
  async create({
    followUp,
    interactionPublicId = null,
  }: {
    followUp: FollowUp
    interactionPublicId?: string | null
  }): Promise<Result<FollowUp>> {
    let interactionId = followUp.interactionId
    if (interactionPublicId !== null) {
      const interaction = await db()
        .selectFrom("crm_interactions")
        .select("id")
        .where("school_id", "=", followUp.schoolId)
        .where("public_id", "=", interactionPublicId)
        .executeTakeFirst()
      if (!interaction) return failure("not_found")
      interactionId = interaction.id
    }

    const now = new Date()
    // L'établissement vient d'être supprimé : introuvable.
    return refusingBrokenReference(failure("not_found"), async () => {
      const row = await db()
        .insertInto("crm_follow_ups")
        .values({
          public_id: newPublicId(),
          school_id: followUp.schoolId,
          assignee_id: followUp.assigneeId,
          due_on: followUp.dueOn,
          reason: followUp.reason,
          status: followUp.status,
          done_at: followUp.doneAt,
          done_by_id: followUp.doneById,
          created_by_id: followUp.createdById,
          interaction_id: interactionId,
          created_at: now,
          updated_at: now,
        })
        .returningAll()
        .executeTakeFirstOrThrow()
      return success(toEntity(row))
    })
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<FollowUp | null> {
    const row = await find(publicId).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  /** Sous verrou : deux « Faite » simultanés laissent le premier auteur et la première date. */
  complete({ publicId, byId, at }: { publicId: string; byId: number; at: Date }): Promise<Result<FollowUp>> {
    return transaction<Result<FollowUp>>(async () => {
      const row = await find(publicId).forUpdate().executeTakeFirst()
      if (!row) return failure("not_found")
      if (row.status !== "open") return success(toEntity(row))

      return success(toEntity(await write(row.id, { status: "done", done_at: at, done_by_id: byId })))
    })
  }

  async reassign({ publicId, assigneeId }: { publicId: string; assigneeId: number }): Promise<Result<FollowUp>> {
    const row = await find(publicId).executeTakeFirst()
    if (!row) return failure("not_found")

    // Comme update! : sans changement, updated_at reste.
    if (row.assignee_id === assigneeId) return success(toEntity(row))
    return success(toEntity(await transaction(() => write(row.id, { assignee_id: assigneeId }))))
  }
}

type Row = Selectable<DB["crm_follow_ups"]>

const find = (publicId: string) => db().selectFrom("crm_follow_ups").selectAll().where("public_id", "=", publicId)

const write = (id: number, values: Partial<Row>): Promise<Row> =>
  db()
    .updateTable("crm_follow_ups")
    .set({ ...values, updated_at: new Date() })
    .where("id", "=", id)
    .returningAll()
    .executeTakeFirstOrThrow()

const toEntity = (row: Row): FollowUp =>
  new FollowUp({
    publicId: row.public_id,
    schoolId: row.school_id,
    assigneeId: row.assignee_id,
    dueOn: row.due_on,
    reason: row.reason,
    status: row.status as FollowUp["status"],
    doneAt: row.done_at,
    doneById: row.done_by_id,
    createdById: row.created_by_id,
    interactionId: row.interaction_id,
  })
