import { NotionPractice } from "./notion-practice.ts"
import { charLength, type Hash, isBlank, isHash, presence, strip, toArray, toText } from "./ruby-text.ts"

export type SheetViolation = readonly [path: string, code: string]

const METHOD_STEPS = { min: 2, max: 8 } as const
const TEXT_MAX = 1_200
const STEP_MAX = 300

/** La fiche au gabarit fixe d'une notion : À retenir, La méthode, Un exemple corrigé, Le piège à éviter (ADR-0116, §4.1 et §6). */
export class NotionSheet {
  static readonly METHOD_STEPS = METHOD_STEPS
  static readonly TEXT_MAX = TEXT_MAX
  static readonly STEP_MAX = STEP_MAX

  readonly remember: string
  readonly methodSteps: readonly string[]
  readonly exampleStatement: string
  readonly exampleSteps: readonly string[]
  readonly pitfall: string
  readonly figureKey: string | null
  /** L'entraînement facultatif, que NotionPractice.errorsFor valide. */
  readonly practice: NotionPractice | null

  constructor(input: {
    remember: string
    methodSteps: readonly string[]
    exampleStatement: string
    exampleSteps: readonly string[]
    pitfall: string
    figureKey: string | null
    practice?: NotionPractice | null
  }) {
    this.remember = input.remember
    this.methodSteps = input.methodSteps
    this.exampleStatement = input.exampleStatement
    this.exampleSteps = input.exampleSteps
    this.pitfall = input.pitfall
    this.figureKey = input.figureKey
    this.practice = input.practice ?? null
  }

  static fromRaw(raw: Hash): NotionSheet {
    const example = isHash(raw.example) ? raw.example : {}
    return new NotionSheet({
      remember: trimmed(raw.remember),
      methodSteps: toArray(raw.method).map(trimmed),
      exampleStatement: trimmed(example.statement),
      exampleSteps: toArray(example.steps).map(trimmed),
      pitfall: trimmed(raw.pitfall),
      figureKey: presence(toText(raw.figure)),
      practice: NotionPractice.fromRaw(raw.practice),
    })
  }

  /** Vide si la fiche est conforme. Ne lève jamais, quelle que soit la forme reçue. */
  static errorsFor(raw: Hash): SheetViolation[] {
    const steps = listOf(raw.method)
    const example = isHash(raw.example) ? raw.example : {}
    const exampleSteps = listOf(example.steps)
    return [
      ...textErrors("remember", raw.remember, TEXT_MAX),
      ...textErrors("pitfall", raw.pitfall, TEXT_MAX),
      ...violations(steps.length < METHOD_STEPS.min || steps.length > METHOD_STEPS.max, "method", "invalid_count"),
      ...steps.flatMap((step, index) => textErrors(`method[${index}]`, step, STEP_MAX)),
      ...textErrors("example.statement", example.statement, TEXT_MAX),
      ...violations(exampleSteps.length !== steps.length, "example.steps", "example_steps_mismatch"),
      ...exampleSteps.flatMap((step, index) => textErrors(`example.steps[${index}]`, step, STEP_MAX)),
    ]
  }
}

const trimmed = (value: unknown): string => strip(toText(value))
const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])
const violations = (isRefused: boolean, path: string, code: string): SheetViolation[] => (isRefused ? [[path, code]] : [])

const textErrors = (path: string, value: unknown, max: number): SheetViolation[] => {
  if (typeof value !== "string" || isBlank(strip(value))) return [[path, "blank"]]
  return violations(charLength(value) > max, path, "too_long")
}
