import type { TaxonomyRepositoryPort } from "../../catalog/ports/taxonomy-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import { isBlank, strip } from "../../identity/validation.ts"
import type { School } from "../../school/entities/school.ts"
import type { ManageSchoolStructurePolicy } from "../../school/policies/manage-school-structure-policy.ts"
import type { SchoolRepositoryPort } from "../../school/ports/school-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import { Classroom } from "../entities/classroom.ts"
import { ClassroomNumbering } from "../entities/classroom-numbering.ts"
import { Placement } from "../entities/placement.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"
import { author, currentSchoolYear } from "./support.ts"

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  schools: SchoolRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  auditLog: AuditLogPort
  policy: ManageSchoolStructurePolicy
  transaction: TransactionPort
  clock: Clock
}

type Input = { actor: Actor | null; schoolPublicId: string; levelSlug: string | null; seriesSlug: string | null }

const strippedOrNull = (text: string | null): string | null => (isBlank(text) ? null : strip(text ?? ""))
const conflict = (reason: string) => failure("conflict", { base: [reason] })

/** « + » : la classe suivante d'un couple niveau/série, nommée comme au barème. */
export class AddLevelClassroom {
  /** Deux « + » simultanés tombent sur le même nom : l'index unique refuse le second, qui recalcule une fois. */
  static readonly ATTEMPTS = 2

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * seriesSlug null pour un niveau sans série. Refus : not_found, forbidden, invalid (niveau, série, nom trop long),
   * conflict { base: ["school_inactive" | "school_draft" | "name_taken"] }.
   */
  async call({ actor, schoolPublicId, levelSlug, seriesSlug }: Input): Promise<Result<Classroom>> {
    const { schools, policy, taxonomy, transaction } = this.#deps
    const school = await schools.findByPublicId({ publicId: schoolPublicId })
    if (school === null) return failure("not_found")
    const allowed = policy.call({ actor, school })
    if (!allowed.ok) return allowed
    if (school.status === "inactive") return conflict("school_inactive")
    // Comme « Ajouter une classe » (décision du porteur, 2026-09-27) : un brouillon est activé d'abord.
    if (school.status === "draft") return conflict("school_draft")

    const placement = Placement.resolve({
      school,
      levelSlug: strippedOrNull(levelSlug),
      seriesSlug: strippedOrNull(seriesSlug),
      lookup: await taxonomy.lookup(),
    })
    if (!placement.ok) return placement

    return transaction.call(() => this.#create(author(actor), school, placement.value, AddLevelClassroom.ATTEMPTS))
  }

  async #create(actor: Actor, school: School, placement: Placement, attempts: number): Promise<Result<Classroom>> {
    const classroom = await this.#build(school, placement)
    if (!classroom.isValid) return failure("invalid", classroom.errors.toRecord())

    const created = await this.#deps.classrooms.create({ classroom })
    if (created.ok) {
      await this.#record(actor, school, created.value)
      return created
    }
    return attempts > 1 ? this.#create(actor, school, placement, attempts - 1) : conflict("name_taken")
  }

  async #build(school: School, placement: Placement): Promise<Classroom> {
    const schoolYear = currentSchoolYear(this.#deps.clock)
    const prefix = ClassroomNumbering.prefix({ levelName: placement.level.name, seriesName: placement.series?.name ?? null })
    const taken = await this.#deps.classrooms.namesIn({ schoolId: school.id, schoolYear })
    const name = ClassroomNumbering.nextName({ prefix, taken })
    return new Classroom({ schoolId: school.id, schoolYear, name, status: "active", ...placement.ids })
  }

  async #record(actor: Actor, school: School, classroom: Classroom): Promise<void> {
    await this.#deps.auditLog.record({
      action: "school.changed",
      actorId: actor.userId,
      at: this.#deps.clock.now(),
      subjectType: "School",
      subjectId: school.id,
      metadata: { change: "classroom_added", classroom_public_id: classroom.publicId, name: classroom.name },
    })
  }
}
