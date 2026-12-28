import { FollowUp, type FollowUpFields } from "../../src/crm/entities/follow-up.ts"
import type { Generation, GenerationFields, GenerationKind } from "../../src/crm/entities/generation.ts"
import type { GenerationRepositoryPort } from "../../src/crm/ports/generation-repository-port.ts"
import { Actor } from "../../src/identity/entities/actor.ts"
import { failure, type Result, success } from "../../src/shared/result.ts"

export const member = (teamRole: string, userId = 7) => new Actor({ userId, role: "team", teamRole })
export const FIELD = member("field")
export const CONTENT = member("content")
export const assignable = (...userIds: number[]) => ({ call: async () => userIds.map((userId) => ({ userId })) })

export const followUp = (fields: Partial<FollowUpFields> = {}) =>
  new FollowUp({
    publicId: "fu-1",
    schoolId: 31,
    assigneeId: 55,
    dueOn: "2026-11-06",
    reason: "Rappeler",
    status: "open",
    doneAt: null,
    doneById: null,
    createdById: 7,
    interactionId: null,
    ...fields,
  })

/** Les générations en mémoire : une seule en attente par école et par type, comme l'index unique de la base. */
export class FakeGenerations implements GenerationRepositoryPort {
  readonly rows: Generation[] = []
  /** L'échec ne peut pas être écrit. */
  unwritable = false
  /** La création est refusée, sans ligne en attente à montrer. */
  conflictOnly = false

  async createPending({ generation }: { generation: Generation }): Promise<Result<Generation>> {
    if (this.conflictOnly || (await this.pendingFor(generation))) return failure("conflict")
    const row = generation.with({ publicId: `gen-${this.rows.length + 1}` })
    this.rows.push(row)
    return success(row)
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<Generation | null> {
    return this.rows.find((row) => row.publicId === publicId) ?? null
  }

  async pendingFor({ schoolId, kind }: { schoolId: number; kind: GenerationKind }): Promise<Generation | null> {
    if (this.conflictOnly) return null
    return this.rows.find((row) => row.schoolId === schoolId && row.kind === kind && row.isPending) ?? null
  }

  async latestDone(key: { schoolId: number; kind: GenerationKind; inputFingerprint: string | null }): Promise<Generation | null> {
    const { schoolId, kind, inputFingerprint } = key
    return (
      this.rows.findLast(
        (row) => row.isDone && row.schoolId === schoolId && row.kind === kind && row.inputFingerprint === inputFingerprint,
      ) ?? null
    )
  }

  async complete({ publicId, content }: { publicId: string; content: string }): Promise<Result<Generation>> {
    return this.change(publicId, { status: "done", content })
  }

  async markFailed({
    publicId,
    errorCode,
    durationMs,
  }: Parameters<GenerationRepositoryPort["markFailed"]>[0]): Promise<Result<Generation>> {
    return this.unwritable ? failure("not_found") : this.change(publicId, { status: "failed", errorCode, durationMs })
  }

  async failStale({ schoolId, kind, before }: { schoolId: number | null; kind: GenerationKind | null; before: Date }): Promise<number> {
    const stale = this.rows.filter(
      (row) => row.isPending && row.schoolId === schoolId && row.kind === kind && row.createdAt !== null && row.createdAt < before,
    )
    for (const row of stale) this.change(row.publicId, { status: "failed", errorCode: "timeout" })
    return stale.length
  }

  change(publicId: string | null, changes: Partial<GenerationFields>): Result<Generation> {
    const index = this.rows.findIndex((row) => row.publicId === publicId)
    const row = this.rows[index]
    if (row === undefined) return failure("not_found")
    const changed = row.with(changes)
    this.rows[index] = changed
    return success(changed)
  }
}
