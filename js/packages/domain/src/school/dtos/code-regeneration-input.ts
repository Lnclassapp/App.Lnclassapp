import { ImportKind } from "../../catalog/entities/import-kind.ts"
import { Errors } from "../../shared/errors.ts"
import { SchoolSelection } from "./school-selection.ts"

/** Les refus d'une case à cocher de Rails (ActiveModel::Type::Boolean) ; tout autre texte vaut oui, le vide vaut null. */
const FALSE_VALUES: readonly unknown[] = [false, "0", "f", "F", "false", "FALSE", "off", "OFF"]

const toBoolean = (value: string | boolean | null): boolean | null =>
  value === null || value === "" ? null : !FALSE_VALUES.includes(value)

/** « 3 912 », « 3 912 » (espace fine), « 3.912 » → 3912 ; rien d'autre qu'un nombre → null. */
function toCount(text: string): number | null {
  const digits = text.replace(/[ \t\r\n\f\v.\u00a0\u202f]/g, "")
  return /^\d{1,7}$/.test(digits) ? Number(digits) : null
}

/** Confirmation d'une régénération de masse (ADR-0096 §4.2). */
export class CodeRegenerationInput {
  static readonly modelKey = "dtos/school/code_regeneration_input"
  static readonly TARGETS: readonly string[] = ImportKind.CODE_REGENERATIONS

  readonly target: string | null
  readonly typedCount: number | null
  /** Vrai par défaut ; seul un refus explicite l'éteint. */
  readonly currentYearOnly: boolean | null
  readonly selection: SchoolSelection
  readonly errors = new Errors()

  constructor(attributes: {
    target?: string | null | undefined
    typedCount?: string | null | undefined
    currentYearOnly?: string | boolean | null | undefined
    selection?: Readonly<Record<string, unknown>> | null | undefined
  }) {
    this.target = attributes.target ?? null
    this.typedCount = toCount(attributes.typedCount ?? "")
    this.currentYearOnly = toBoolean(attributes.currentYearOnly === undefined ? true : attributes.currentYearOnly)
    this.selection = SchoolSelection.from(attributes.selection)
    if (!CodeRegenerationInput.TARGETS.includes(this.target ?? "")) this.errors.add("target", "inclusion")
  }

  get isValid(): boolean {
    return this.errors.empty
  }
}
