import { Validated } from "../../identity/validation.ts"
import { squish } from "../../shared/natural-key.ts"
import { Classroom } from "../entities/classroom.ts"
import { castInteger, validateIntegerIn } from "../integer-attribute.ts"

export type ClassroomSettingsFields = { readonly suffix?: string | null; readonly maxStudents?: string | number | null }

/** « Modifier la classe » : la fin du nom (le préfixe du barème est fixe) et le plafond (ADR-0041, 0098). */
export class ClassroomSettingsInput extends Validated {
  static readonly modelKey = "dtos/classroom/classroom_settings_input"

  readonly suffix: string
  readonly maxStudents: number | null

  constructor({ suffix = null, maxStudents = null }: ClassroomSettingsFields = {}) {
    super()
    this.suffix = squish(suffix ?? "")
    this.maxStudents = castInteger(maxStudents)
  }

  protected validate(): void {
    this.requirePresence("suffix", this.suffix)
    // La longueur du nom complet dépend du préfixe : le use case la juge (suffix : too_long).
    validateIntegerIn(this.errors, "max_students", this.maxStudents, 1, Classroom.MAX_STUDENTS_LIMIT)
  }
}
