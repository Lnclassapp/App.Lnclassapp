import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { SchoolInput } from "../dtos/school-input.ts"
import { School } from "../entities/school.ts"
import type { ManageSchoolPolicy } from "../policies/manage-school-policy.ts"
import type { DrenaRepositoryPort } from "../ports/drena-repository-port.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"
import { author } from "./support.ts"

type Dependencies = {
  schools: SchoolRepositoryPort
  drenas: DrenaRepositoryPort
  auditLog: AuditLogPort
  policy: ManageSchoolPolicy
  transaction: TransactionPort
  clock: Clock
}

const audited = (school: School) => ({
  drena_id: school.drenaId,
  name: school.name,
  sigle: school.sigle,
  school_type: school.schoolType,
  status: school.status,
  cycle: school.cycle,
  national_code: school.nationalCode,
})

/** Modifie un établissement ; aucune classe n'est créée ni supprimée. */
export class UpdateSchool {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, not_found, invalid, conflict (nom pris, code national pris). */
  async call({ actor, publicId, dto }: { actor: Actor | null; publicId: string; dto: SchoolInput }): Promise<Result<School>> {
    const { schools, drenas, policy, transaction } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const current = await schools.findByPublicId({ publicId })
    if (current === null) return failure("not_found")
    if (!dto.errors.empty || dto.drenaPublicId === null) return failure("invalid", dto.errors.toRecord())

    const drena = await drenas.findByPublicId({ publicId: dto.drenaPublicId })
    if (drena === null) return failure("invalid", { drena_public_id: ["inclusion"] })

    return transaction.call(async () => {
      const { name, sigle, schoolType, status, cycle, nationalCode } = dto
      const school = new School({
        id: current.id,
        publicId: current.publicId,
        drenaId: drena.id,
        name,
        sigle,
        schoolType,
        status,
        cycle,
        nationalCode,
      })
      const updated = await schools.update({ school })
      if (updated.ok) await this.#record(author(actor), current, updated.value)
      return updated
    })
  }

  async #record(actor: Actor, before: School, after: School): Promise<void> {
    const previous = Object.entries(audited(before))
    const next = Object.values(audited(after))
    const changes = Object.fromEntries(previous.flatMap(([key, from], i) => (from === next[i] ? [] : [[key, [from, next[i]]]])))
    await this.#deps.auditLog.record({
      action: "school.changed",
      actorId: actor.userId,
      at: this.#deps.clock.now(),
      subjectType: "School",
      subjectId: after.id,
      metadata: { change: "updated", public_id: after.publicId, changes },
    })
  }
}
