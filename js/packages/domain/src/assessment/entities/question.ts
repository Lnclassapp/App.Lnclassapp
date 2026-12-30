import type { ContentImage } from "../../shared/content-image.ts"
import type { Answer } from "./answer.ts"
import { Blanks } from "./question-kinds/blanks.ts"
import { Choice } from "./question-kinds/choice.ts"
import { FillBlank } from "./question-kinds/fill-blank.ts"
import { Matching } from "./question-kinds/matching.ts"
import { Notebook } from "./question-kinds/notebook.ts"
import { Numeric } from "./question-kinds/numeric.ts"
import { Ordering } from "./question-kinds/ordering.ts"
import type { AnswerParts, QuestionKind, QuestionResponse } from "./question-kinds/question-kind.ts"
import { Select } from "./question-kinds/select.ts"
import { Written } from "./question-kinds/written.ts"
import { isEmptyText } from "./text.ts"

/** Type de question → nom court de ses règles. L'ordre est celui du menu de l'équipe. */
const KINDS = {
  true_false: "choice",
  single_choice: "choice",
  multiple_correct_2: "choice",
  multiple_correct_3: "choice",
  fill_blank: "fill_blank",
  numeric: "numeric",
  ordering: "ordering",
  matching: "matching",
  select: "select",
  written: "written",
  notebook: "notebook",
} as const
export type QuestionType = keyof typeof KINDS
export type QuestionKindName = (typeof KINDS)[QuestionType]

const RULES: Readonly<Record<QuestionKindName, QuestionKind>> = {
  choice: Choice,
  fill_blank: FillBlank,
  numeric: Numeric,
  ordering: Ordering,
  matching: Matching,
  select: Select,
  written: Written,
  notebook: Notebook,
}

const isKnownType = (type: string | null): type is QuestionType => type !== null && Object.hasOwn(KINDS, type)

export type QuestionFields = {
  readonly id: number
  readonly position: number
  readonly content: string
  readonly explanation: string | null
  readonly questionType: string
  /** Dans l'ordre des positions. */
  readonly answers: readonly Answer[]
  /** La marge d'un type numeric. */
  readonly numericTolerance?: number | null
  /** L'image annoncée par l'import (ADR-0105 §4.6). */
  readonly imageDescription?: string | null
  readonly image?: ContentImage | null
  /** De 0,5 à 20, par demi-point ; 1 par défaut (ADR-0115). */
  readonly points?: number
  /** L'unité d'une réponse chiffrée. */
  readonly unit?: string | null
  /** Le début de phrase d'une réponse rédigée. */
  readonly starter?: string | null
  /** La grille de vérification d'une réponse rédigée, jamais enregistrée côté élève. */
  readonly criteria?: readonly string[]
  readonly hint?: string | null
}

export type QuestionStructure = {
  questionType: string | null
  answers: readonly AnswerParts[]
  content?: string | null
  numericTolerance?: number | null
  explanation?: string | null
  points?: number | null
  unit?: string | null
  starter?: string | null
  criteria?: readonly string[]
}

export class Question {
  static readonly KINDS: Readonly<Record<QuestionType, QuestionKindName>> = KINDS
  static readonly TYPES = Object.keys(KINDS) as readonly QuestionType[]
  static readonly EXPECTED = Choice.EXPECTED
  /** La contrainte SQL questions_points_range dit la même chose. */
  static readonly POINTS = { min: 0.5, max: 20 } as const

  readonly id: number
  readonly position: number
  readonly content: string
  readonly explanation: string | null
  readonly questionType: string
  readonly answers: readonly Answer[]
  readonly numericTolerance: number | null
  readonly imageDescription: string | null
  readonly image: ContentImage | null
  readonly points: number
  readonly unit: string | null
  readonly starter: string | null
  readonly criteria: readonly string[]
  readonly hint: string | null

  constructor(fields: QuestionFields) {
    this.id = fields.id
    this.position = fields.position
    this.content = fields.content
    this.explanation = fields.explanation
    this.questionType = fields.questionType
    this.answers = fields.answers
    this.numericTolerance = fields.numericTolerance ?? null
    this.imageDescription = fields.imageDescription ?? null
    this.image = fields.image ?? null
    this.points = fields.points ?? 1
    this.unit = fields.unit ?? null
    this.starter = fields.starter ?? null
    this.criteria = fields.criteria ?? []
    this.hint = fields.hint ?? null
  }

  /** Les règles du type, ou null pour un type inconnu. */
  static kindFor(questionType: string | null): QuestionKind | null {
    return isKnownType(questionType) ? RULES[KINDS[questionType]] : null
  }

  static kindNameFor(questionType: string | null): QuestionKindName | null {
    return isKnownType(questionType) ? KINDS[questionType] : null
  }

  /** Vide si la question est bien construite (ADR-0039, ADR-0091 §4.2, ADR-0115). */
  static structureErrorsFor(structure: QuestionStructure): string[] {
    const { questionType, answers, points = 1, unit = null, starter = null, criteria = [] } = structure
    const kind = Question.kindFor(questionType)
    if (kind === null || questionType === null) return ["unknown_question_type"]

    const { content, numericTolerance = null, explanation = null } = structure
    const errors = kind.structureErrors({
      questionType,
      answers,
      content: content ?? "",
      numericTolerance,
      explanation,
      unit,
      starter,
      criteria,
    })
    return [...errors, ...Question.#commonErrors(kind, { points, unit, starter, criteria })]
  }

  /** Points de 0,5 à 20 par demi-point ; unité, début de phrase et grille seulement sur le type qui les porte. */
  static #commonErrors(
    kind: QuestionKind,
    {
      points,
      unit,
      starter,
      criteria,
    }: { points: number | null; unit: string | null; starter: string | null; criteria: readonly string[] },
  ): string[] {
    const { min, max } = Question.POINTS
    const errors: string[] = []
    if (points === null || !(points >= min && points <= max && Number.isInteger(points * 2))) errors.push("points_out_of_range")
    if (!isEmptyText(unit) && kind !== Numeric) errors.push("unit_not_allowed")
    if (!isEmptyText(starter) && kind !== Written) errors.push("starter_not_allowed")
    if (criteria.length > 0 && kind !== Written) errors.push("criteria_not_allowed")
    return errors
  }

  get kind(): QuestionKind | null {
    return Question.kindFor(this.questionType)
  }

  get kindName(): QuestionKindName | null {
    return Question.kindNameFor(this.questionType)
  }

  /** Le nombre de propositions à cocher ; n'existe que pour un type à choix. */
  get expectedCount(): number {
    const count = Question.EXPECTED[this.questionType]
    if (count === undefined) throw new Error(`${this.questionType} n'attend pas un nombre de propositions`)
    return count
  }

  /** De 1 à 6 cases ; 1 sans réponse. */
  get blanks(): number {
    return Blanks.count(this.answers)
  }

  /** response : une réponse par case (ou celle de la seule case). */
  blankResults(response: QuestionResponse): boolean[] {
    return this.#rules.blankResults(this, response)
  }

  get answerIds(): number[] {
    return this.answers.map(({ id }) => id)
  }

  get correctAnswerIds(): number[] {
    return this.answers.filter(({ correct }) => correct).map(({ id }) => id)
  }

  /** Le bon ordre d'une question « ordering », la colonne de gauche d'un « matching ». */
  get idsByPosition(): number[] {
    return [...this.answers].sort((a, b) => a.position - b.position).map(({ id }) => id)
  }

  /** response : identifiants (choix, ordre, relier) ou texte saisi (trous, nombre), selon kind.INPUT. */
  isWellFormed(response: QuestionResponse): boolean {
    return this.#rules.isWellFormed(this, response)
  }

  isCorrect(response: QuestionResponse): boolean {
    return this.#rules.isCorrect(this, response)
  }

  get structureErrors(): string[] {
    return Question.structureErrorsFor(this)
  }

  /** Corrigée par la machine : seules ces questions entrent dans la note. Un type inconnu ne l'est pas. */
  get isAutoGraded(): boolean {
    return this.kind?.AUTO_GRADED ?? false
  }

  /** Ce qui manque pour publier, sans gêner l'enregistrement d'un brouillon (ADR-0105 §4.4). */
  get imageErrors(): string[] {
    if (this.image !== null) return this.image.hasAlt ? [] : ["image_alt_blank"]
    return isEmptyText(this.imageDescription) ? [] : ["image_missing"]
  }

  /** Copie montrable avant une tentative : aucune proposition ne dit si elle est correcte. */
  withoutCorrection(): Question {
    return this.with({ answers: this.answers.map((answer) => answer.with({ correct: null })) })
  }

  with(changes: Partial<QuestionFields>): Question {
    return new Question({ ...this, ...changes })
  }

  get #rules(): QuestionKind {
    const { kind } = this
    if (kind === null) throw new Error(`type de question inconnu : ${this.questionType}`)
    return kind
  }
}
