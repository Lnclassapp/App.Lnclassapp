import { Validated } from "../../identity/validation.ts"
import { isBlank, strip } from "../../shared/natural-key.ts"
import { ClassroomPlan } from "../entities/classroom-plan.ts"
import type { ClassroomPlanLineCounts } from "../entities/default-classroom-plan.ts"

const { min, max } = ClassroomPlan.COUNTS
const INTEGER = /^[+-]?\d+$/
/** Ce que lit Float() de Ruby : « 1e1 », « 4_0 », « 5. » ; un nombre, mais pas un entier pour Rails. */
const FLOAT = /^[+-]?(?:\d+(?:_\d+)*(?:\.(?:\d+(?:_\d+)*)?)?|\.\d+(?:_\d+)*)(?:e[+-]?\d+(?:_\d+)*)?$/i

export type ClassroomPlanLineFields = {
  readonly publicCount?: string | number | null
  readonly privateCount?: string | number | null
}

/** Les deux nombres d'une ligne du barème, gardés tels que saisis : un texte ne devient pas zéro, et l'erreur le réaffiche (ADR-0058). */
export class ClassroomPlanLineInput extends Validated {
  static readonly modelKey = "dtos/classroom/classroom_plan_line_input"
  static readonly COUNTS = ClassroomPlan.COUNTS

  readonly publicCount: string | null
  readonly privateCount: string | null

  constructor({ publicCount = null, privateCount = null }: ClassroomPlanLineFields = {}) {
    super()
    this.publicCount = publicCount === null ? null : strip(String(publicCount))
    this.privateCount = privateCount === null ? null : strip(String(privateCount))
  }

  /** Les nombres actuels d'une ligne. */
  static fromCounts(counts: ClassroomPlanLineCounts): ClassroomPlanLineInput {
    return new ClassroomPlanLineInput({ publicCount: counts.public, privateCount: counts.private })
  }

  /** Appelé sur une saisie valide. */
  get counts(): { readonly public: number; readonly private: number } {
    return { public: Number(this.publicCount) + 0, private: Number(this.privateCount) + 0 }
  }

  protected validate(): void {
    this.requirePresence("public_count", this.publicCount)
    this.requirePresence("private_count", this.privateCount)
    this.#requireCount("public_count", this.publicCount)
    this.#requireCount("private_count", this.privateCount)
  }

  #requireCount(attribute: string, value: string | null): void {
    if (value === null || isBlank(value)) return
    if (!FLOAT.test(value)) this.errors.add(attribute, "not_a_number")
    else if (!INTEGER.test(value)) this.errors.add(attribute, "not_an_integer")
    else if (Number(value) < min) this.errors.add(attribute, { code: "greater_than_or_equal_to", count: min })
    else if (Number(value) > max) this.errors.add(attribute, { code: "less_than_or_equal_to", count: max })
  }
}
