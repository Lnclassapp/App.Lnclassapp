import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { TaxonomyRepositoryPort } from "../../catalog/ports/taxonomy-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { SchoolRepositoryPort } from "../../school/ports/school-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { ClassroomInput } from "../dtos/classroom-input.ts"
import { Classroom } from "../entities/classroom.ts"
import { Placement } from "../entities/placement.ts"
import type { ManageClassroomPolicy } from "../policies/manage-classroom-policy.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"
import { author, currentSchoolYear } from "./support.ts"

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  schools: SchoolRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  policy: ManageClassroomPolicy
  clock: Clock
  eventLog: EventLogPort
}

export class CreateClassroom {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, invalid, not_found (établissement), conflict (établissement désactivé ou en brouillon, nom pris). */
  async call({ actor, dto }: { actor: Actor | null; dto: ClassroomInput }): Promise<Result<Classroom>> {
    const { classrooms, schools, taxonomy, policy, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())
    const school = await schools.findByPublicId({ publicId: dto.schoolPublicId })
    if (school === null) return failure("not_found")
    if (school.status === "inactive") return failure("conflict", { base: ["school_inactive"] })
    // Décision du porteur (2026-09-27) : un établissement en brouillon est activé avant de recevoir une classe.
    if (school.status === "draft") return failure("conflict", { base: ["school_draft"] })

    const placement = Placement.resolve({
      school,
      levelSlug: dto.levelSlug,
      seriesSlug: dto.seriesSlug,
      lookup: await taxonomy.lookup(),
    })
    if (!placement.ok) return placement

    const created = await classrooms.create({
      classroom: new Classroom({
        schoolId: school.id,
        schoolYear: currentSchoolYear(clock),
        status: "active",
        ...placement.value.ids,
        ...dto.toH(),
      }),
    })
    if (created.ok) await this.#logCreated(author(actor), created.value, dto.levelSlug)
    return created
  }

  /** Le journal ne fait jamais échouer la création : le retour de record n'est pas lu. */
  async #logCreated(actor: Actor, classroom: Classroom, levelSlug: string | null): Promise<void> {
    await this.#deps.eventLog.record({
      event: new Event({
        name: "class_created",
        userId: actor.userId,
        role: actor.role,
        schoolId: classroom.schoolId,
        classroomId: classroom.id,
        occurredAt: this.#deps.clock.now(),
        dedupKey: `class:${classroom.id}`,
        properties: { level: levelSlug },
      }),
    })
  }
}
