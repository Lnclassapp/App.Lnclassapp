import type { TaxonomyRepositoryPort } from "../../catalog/ports/taxonomy-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import { charLength } from "../../school/entities/ruby-text.ts"
import type { School } from "../../school/entities/school.ts"
import type { ManageSchoolStructurePolicy } from "../../school/policies/manage-school-structure-policy.ts"
import type { SchoolRepositoryPort } from "../../school/ports/school-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ClassroomSettingsInput } from "../dtos/classroom-settings-input.ts"
import { Classroom } from "../entities/classroom.ts"
import { ClassroomNumbering } from "../entities/classroom-numbering.ts"
import type { ClassroomRepositoryPort, SettingsChange } from "../ports/classroom-repository-port.ts"
import { author, isInCurrentYear } from "./support.ts"

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  schools: SchoolRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  auditLog: AuditLogPort
  policy: ManageSchoolStructurePolicy
  transaction: TransactionPort
  clock: Clock
}

type Input = { actor: Actor | null; schoolPublicId: string; classroomPublicId: string; dto: ClassroomSettingsInput }

/** Le suffixe du nom (après le préfixe du barème) et le plafond d'une classe (ADR-0098). */
export class UpdateClassroom {
  static readonly NAME_MAX = Classroom.NAME_MAX

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * Tout statut d'établissement pour l'équipe ; la direction, son seul établissement actif. Rien de changé : succès sans trace.
   * Refus : not_found (établissement, classe hors de lui ou de l'année), forbidden, invalid ({ suffix: ["blank" | "too_long"] },
   * max_students), conflict ({ base: ["archived"] }, max_students sous l'effectif, { suffix: ["taken"] }).
   */
  async call({ actor, schoolPublicId, classroomPublicId, dto }: Input): Promise<Result<Classroom>> {
    const { classrooms, schools, policy, transaction, clock } = this.#deps
    const school = await schools.findByPublicId({ publicId: schoolPublicId })
    if (school === null) return failure("not_found")
    const allowed = policy.call({ actor, school })
    if (!allowed.ok) return allowed
    const classroom = await classrooms.findByPublicId({ publicId: classroomPublicId })
    if (!isInCurrentYear(classroom, school, clock)) return failure("not_found")
    if (classroom.isArchived) return failure("conflict", { base: ["archived"] })
    const { maxStudents } = dto
    if (!dto.isValid || maxStudents === null) return failure("invalid", dto.errors.toRecord())

    const name = ClassroomNumbering.fullName({ prefix: await this.#prefixOf(classroom), suffix: dto.suffix })
    if (charLength(name) > UpdateClassroom.NAME_MAX) return failure("invalid", { suffix: ["too_long"] })
    if (name === classroom.name && maxStudents === classroom.maxStudents) return success(classroom)

    return transaction.call(async (): Promise<Result<Classroom>> => {
      const changed = await classrooms.updateSettings({ id: classroom.id, name, maxStudents })
      if (!changed.ok) return changed
      await this.#record(author(actor), school, changed.value)
      return success(changed.value.after)
    })
  }

  /** Une classe a toujours son niveau ; sa série, seulement aux niveaux qui en ont (clés étrangères). */
  async #prefixOf(classroom: Classroom): Promise<string> {
    const lookup = await this.#deps.taxonomy.lookup()
    const level = lookup.levels.find(({ id }) => id === classroom.levelId)
    if (!level) throw new Error(`niveau inconnu pour la classe ${classroom.id}`)
    const series = lookup.series.find(({ id }) => id === classroom.seriesId)
    return ClassroomNumbering.prefix({ levelName: level.name, seriesName: series?.name ?? null })
  }

  /** La trace dit l'état lu sous le verrou de la classe, même si une autre écriture a passé depuis la lecture. */
  async #record(actor: Actor, school: School, { before, after }: SettingsChange): Promise<void> {
    await this.#deps.auditLog.record({
      action: "school.changed",
      actorId: actor.userId,
      at: this.#deps.clock.now(),
      subjectType: "School",
      subjectId: school.id,
      metadata: {
        change: "classroom_updated",
        classroom_public_id: after.publicId,
        name: after.name,
        previous_name: before.name,
        max_students: after.maxStudents,
        previous_max_students: before.maxStudents,
      },
    })
  }
}
