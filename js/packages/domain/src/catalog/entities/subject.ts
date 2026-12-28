import type { Errors } from "../../shared/errors.ts"
import { presence, squish, strip } from "./ruby-text.ts"
import { Validation } from "./validation.ts"

/** Un sujet de devoir d'une leçon (titre, notions mobilisées, ordre) ; ses exercices n'ont pas de notion (ADR-0121). */
export class Subject {
  static readonly TITLE_MAX = 200
  static readonly NOTIONS_MAX = 600

  readonly id: number | null
  readonly courseId: number | null
  readonly position: number | null
  readonly title: string | null
  readonly notions: string | null
  readonly errors: Errors

  constructor(input: {
    id?: number | null
    courseId: number | null
    position: number | null
    title: string | null
    notions: string | null
  }) {
    this.id = input.id ?? null
    this.courseId = input.courseId
    this.position = input.position
    this.title = input.title === null ? null : squish(input.title)
    this.notions = input.notions === null ? null : presence(strip(input.notions))
    this.errors = new Validation()
      .text("title", this.title, Subject.TITLE_MAX)
      .text("notions", this.notions, Subject.NOTIONS_MAX)
      .present("course_id", this.courseId)
      .integer("position", this.position, "greater_than", 0).errors
  }

  get isValid(): boolean {
    return this.errors.empty
  }
}
