import { Validated } from "../../identity/validation.ts"
import { isBlank, squish, strip } from "../../shared/natural-key.ts"
import { Classroom } from "../entities/classroom.ts"
import { castInteger, validateIntegerIn } from "../integer-attribute.ts"

export type ClassroomInputFields = {
  readonly schoolPublicId?: string | null
  readonly levelSlug?: string | null
  readonly seriesSlug?: string | null
  readonly name?: string | null
  readonly maxStudents?: string | number | null
}

/** Création d'une classe par l'équipe : établissement, niveau et série par slugs, nom, plafond (ADR-0030, 0041). */
export class ClassroomInput extends Validated {
  static readonly modelKey = "dtos/classroom/classroom_input"

  readonly schoolPublicId: string
  readonly levelSlug: string | null
  readonly seriesSlug: string | null
  /** Aucune mise en majuscules : le nom garde la casse saisie. */
  readonly name: string
  readonly maxStudents: number | null

  constructor({
    schoolPublicId = null,
    levelSlug = null,
    seriesSlug = null,
    name = null,
    maxStudents = Classroom.MAX_STUDENTS,
  }: ClassroomInputFields = {}) {
    super()
    this.schoolPublicId = schoolPublicId ?? ""
    this.levelSlug = slugOrNull(levelSlug)
    this.seriesSlug = slugOrNull(seriesSlug)
    this.name = squish(name ?? "")
    this.maxStudents = castInteger(maxStudents)
  }

  /** Niveau, série et établissement restent à part : le use case les résout avant de construire l'entité. */
  toH(): { readonly name: string; readonly maxStudents: number | null } {
    return { name: this.name, maxStudents: this.maxStudents }
  }

  protected validate(): void {
    this.requirePresence("school_public_id", this.schoolPublicId)
    this.requirePresence("level_slug", this.levelSlug)
    this.requirePresence("name", this.name)
    if ([...this.name].length > Classroom.NAME_MAX) this.errors.add("name", { code: "too_long", count: Classroom.NAME_MAX })
    validateIntegerIn(this.errors, "max_students", this.maxStudents, 1, Classroom.MAX_STUDENTS_LIMIT)
  }
}

const slugOrNull = (value: string | null): string | null => {
  const slug = strip(value ?? "")
  return isBlank(slug) ? null : slug
}
