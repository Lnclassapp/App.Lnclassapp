import type { TaxonomyRepositoryPort } from "../../catalog/ports/taxonomy-repository-port.ts"
import type { SchoolRepositoryPort } from "../../school/ports/school-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { StudentRegistrationInput } from "../dtos/student-registration-input.ts"
import type { Classroom } from "../entities/classroom.ts"
import type { StudentArrivalChannel } from "../entities/student-arrival-channel.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"
import { currentSchoolYear } from "./support.ts"

/** La classe désignée et la voie qui y mène. */
export type ClassroomDestination = { readonly classroom: Classroom; readonly via: StudentArrivalChannel }

export type ClassroomDesignationDependencies = {
  classrooms: ClassroomRepositoryPort
  schools: SchoolRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  clock: Clock
}

/** Les champs de la saisie qui désignent la classe. */
type Choice = Pick<StudentRegistrationInput, "linkToken" | "joinCode" | "schoolPublicId" | "levelSlug" | "classroomPublicId">

/** La classe qu'un élève désigne : par le jeton d'un lien, par un code, ou par la cascade des listes. À appeler dans une transaction. */
export class ClassroomDesignation {
  static readonly STANDARD = "standard"
  static readonly LINK = "link"
  static readonly CODE = "code"
  static readonly BLANK = { classroom_public_id: ["blank"] }
  static readonly UNAVAILABLE = { classroom_public_id: ["unavailable"] }
  static readonly UNKNOWN_CODE = { join_code: ["unknown"] }

  readonly #deps: ClassroomDesignationDependencies

  constructor(deps: ClassroomDesignationDependencies) {
    this.#deps = deps
  }

  /**
   * Avec un jeton, la classe du lien, qui ne retombe pas sur la cascade (ADR-0085 §4.1) ; sans, celle du code, sinon la classe choisie.
   * ADR-0088 : le lien d'une classe archivée dit pourquoi il refuse ; tout autre lien mort reste inconnu. Refus : invalid, not_found,
   * forbidden { base: ["classroom_archived"] }.
   */
  async designate(dto: Choice): Promise<Result<ClassroomDestination>> {
    if (dto.linkToken === null) return this.codedOrChosen(dto)

    const linked = await this.linked(dto.linkToken)
    if (linked !== null) return success(linked)
    if (!(await this.isArchivedLink(dto.linkToken))) return failure("not_found")
    return failure("forbidden", { base: ["classroom_archived"] })
  }

  /**
   * Le lien n'ouvre qu'une classe active d'un établissement actif, verrouillée (ADR-0041). null : pas de jeton, jeton inconnu ou changé,
   * classe archivée, établissement qui n'est pas actif.
   */
  async linked(token: string | null): Promise<ClassroomDestination | null> {
    const classroom = token === null ? null : await this.#deps.classrooms.lockByLinkToken({ token })
    return classroom?.isActive && (await this.#isInActiveSchool(classroom)) ? { classroom, via: ClassroomDesignation.LINK } : null
  }

  /**
   * ADR code-de-classe §4.6 : le code ouvre une classe active d'un établissement actif, lue puis verrouillée. Une classe archivée, un
   * établissement qui n'est pas actif et un code inconnu ou mal formé se ressemblent : null (CA-B3).
   */
  async coded(code: string | null): Promise<ClassroomDestination | null> {
    const { classrooms } = this.#deps
    const found = code === null ? null : await classrooms.findByJoinCode({ code })
    const classroom = found && (await classrooms.lockByPublicId({ publicId: found.publicId }))
    // Relu sous le verrou : un code changé entre la lecture et le verrou n'ouvre plus la classe (§4.3).
    if (!classroom || classroom.joinCode !== code || !classroom.isActive) return null
    return (await this.#isInActiveSchool(classroom)) ? { classroom, via: ClassroomDesignation.CODE } : null
  }

  /** Un code envoyé l'emporte sur les listes de la cascade, qui ne sont alors pas lues ; il ne retombe pas sur elles. */
  async codedOrChosen(dto: Choice): Promise<Result<ClassroomDestination>> {
    if (dto.joinCode === null) return this.chosen(dto)

    const coded = await this.coded(dto.joinCode)
    return coded === null ? failure("invalid", ClassroomDesignation.UNKNOWN_CODE) : success(coded)
  }

  /** Le jeton d'une classe archivée d'un établissement actif, pour refuser avec le motif (ADR-0088). */
  async isArchivedLink(token: string | null): Promise<boolean> {
    const classroom = token === null ? null : await this.#deps.classrooms.lockByLinkToken({ token })
    return classroom?.isArchived ? this.#isInActiveSchool(classroom) : false
  }

  /** ADR-0085 §4.2 : la classe choisie doit être de celles que la cascade propose, sinon la même erreur sous le champ. */
  async chosen(dto: Choice): Promise<Result<ClassroomDestination>> {
    if (dto.classroomPublicId === null) return failure("invalid", ClassroomDesignation.BLANK)

    const classroom = await this.#deps.classrooms.lockByPublicId({ publicId: dto.classroomPublicId })
    if (classroom === null || !(await this.#isListed(classroom, dto))) return failure("invalid", ClassroomDesignation.UNAVAILABLE)
    return success({ classroom, via: ClassroomDesignation.STANDARD })
  }

  /** Active, de l'année en cours, du niveau et de l'établissement envoyés, établissement actif. */
  async #isListed(classroom: Classroom, dto: Choice): Promise<boolean> {
    if (!classroom.isActive || classroom.schoolYear !== currentSchoolYear(this.#deps.clock)) return false

    const school = await this.#schoolOf(classroom)
    const level = dto.levelSlug === null ? null : await this.#deps.taxonomy.findLevel({ slug: dto.levelSlug })
    return school.isActive && school.publicId === dto.schoolPublicId && level?.id === classroom.levelId
  }

  async #isInActiveSchool(classroom: Classroom): Promise<boolean> {
    return (await this.#schoolOf(classroom)).isActive
  }

  async #schoolOf(classroom: Classroom) {
    const school = await this.#deps.schools.findById({ id: classroom.schoolId })
    if (school === null) throw new Error(`classe ${classroom.id} sans établissement`) // Clé étrangère, NOT NULL.
    return school
  }
}
