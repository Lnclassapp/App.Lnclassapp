import { type DB, db, isForeignKeyViolation, isUniqueViolation, transaction } from "@lnclass/db"
import { Generation, type GenerationErrorCode, type GenerationKind } from "@lnclass/domain/crm/entities/generation"
import type { GenerationRepositoryPort } from "@lnclass/domain/crm/ports/generation-repository-port"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable, Updateable } from "kysely"
import { fileStore } from "#server/infrastructure/shared/file-store.ts"

type Row = Selectable<DB["crm_generations"]>

/** Générations des modèles de langage ; une seule en cours par école et par type. */
export class GenerationRepository implements GenerationRepositoryPort {
  /** L'index unique partiel (school_id, kind) WHERE status = 'pending' tranche la course entre deux clics simultanés. */
  async createPending({ generation }: { generation: Generation }): Promise<Result<Generation>> {
    const now = new Date()
    try {
      const row = await transaction(
        () =>
          db()
            .insertInto("crm_generations")
            .values({
              public_id: newPublicId(),
              school_id: generation.schoolId,
              kind: generation.kind,
              status: "pending",
              requested_by_id: generation.requestedById,
              follow_up_id: generation.followUpId,
              input_fingerprint: generation.inputFingerprint,
              created_at: now,
              updated_at: now,
            })
            .returningAll()
            .executeTakeFirstOrThrow(),
        { requiresNew: true },
      )
      return success(toEntity(row))
    } catch (error) {
      // L'établissement vient d'être supprimé.
      if (isForeignKeyViolation(error)) return failure("not_found")
      if (!isUniqueViolation(error)) throw error
      return failure("conflict")
    }
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<Generation | null> {
    return read(await db().selectFrom("crm_generations").selectAll().where("public_id", "=", publicId).executeTakeFirst())
  }

  async pendingFor({ schoolId, kind }: { schoolId: number; kind: GenerationKind }): Promise<Generation | null> {
    return read(await ofSchool(schoolId, kind).where("status", "=", "pending").executeTakeFirst())
  }

  async latestDone(input: { schoolId: number; kind: GenerationKind; inputFingerprint: string | null }): Promise<Generation | null> {
    if (isBlank(input.inputFingerprint)) return null
    return read(
      await ofSchool(input.schoolId, input.kind)
        .where("status", "=", "done")
        .where("input_fingerprint", "=", input.inputFingerprint)
        .orderBy("created_at", "desc")
        .orderBy("id", "desc")
        .limit(1)
        .executeTakeFirst(),
    )
  }

  complete(input: {
    publicId: string
    content: string
    model: string | null
    inputTokens: number | null
    outputTokens: number | null
    durationMs: number | null
  }): Promise<Result<Generation>> {
    return finish(input.publicId, {
      status: "done",
      content: input.content,
      model: input.model,
      input_tokens: input.inputTokens,
      output_tokens: input.outputTokens,
      duration_ms: input.durationMs,
    })
  }

  markFailed(input: { publicId: string; errorCode: GenerationErrorCode; durationMs: number | null }): Promise<Result<Generation>> {
    return finish(input.publicId, { status: "failed", error_code: input.errorCode, duration_ms: input.durationMs })
  }

  /** L'audio est purgé avant la fermeture : si la purge échoue, la ligne reste en attente et sera reprise au prochain passage. */
  async failStale({ schoolId, kind, before }: { schoolId: number | null; kind: GenerationKind | null; before: Date }): Promise<number> {
    const stale = await db()
      .selectFrom("crm_generations")
      .select("id")
      .where("status", "=", "pending")
      .where("created_at", "<", before)
      .$if(schoolId !== null, (query) => query.where("school_id", "=", schoolId))
      .$if(kind !== null, (query) => query.where("kind", "=", kind))
      .orderBy("id")
      .execute()
    let closed = 0
    for (const { id } of stale) {
      await fileStore.purge({ recordType: "Orm::CrmGeneration", recordId: id, name: "audio" })
      const { numUpdatedRows } = await db()
        .updateTable("crm_generations")
        .set({ status: "failed", error_code: "timeout", updated_at: new Date() })
        .where("id", "=", id)
        .where("status", "=", "pending")
        .executeTakeFirstOrThrow()
      closed += Number(numUpdatedRows)
    }
    return closed
  }
}

const ofSchool = (schoolId: number, kind: GenerationKind) =>
  db().selectFrom("crm_generations").selectAll().where("school_id", "=", schoolId).where("kind", "=", kind)

/** Écriture conditionnelle : seule une ligne encore en attente est écrite (une seconde tâche n'écrase pas un résultat). */
async function finish(publicId: string, values: Updateable<DB["crm_generations"]>): Promise<Result<Generation>> {
  const known = await db().selectFrom("crm_generations").select("id").where("public_id", "=", publicId).executeTakeFirst()
  if (!known) return failure("not_found")

  const written = await db()
    .updateTable("crm_generations")
    .set({ ...values, updated_at: new Date() })
    .where("id", "=", known.id)
    .where("status", "=", "pending")
    .returningAll()
    .executeTakeFirst()
  return written ? success(toEntity(written)) : failure("conflict")
}

const read = (row: Row | undefined): Generation | null => (row ? toEntity(row) : null)

const toEntity = (row: Row): Generation =>
  new Generation({
    publicId: row.public_id,
    schoolId: row.school_id,
    kind: row.kind as Generation["kind"],
    status: row.status as Generation["status"],
    requestedById: row.requested_by_id,
    followUpId: row.follow_up_id,
    inputFingerprint: row.input_fingerprint,
    content: row.content,
    errorCode: row.error_code as Generation["errorCode"],
    model: row.model,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
  })
