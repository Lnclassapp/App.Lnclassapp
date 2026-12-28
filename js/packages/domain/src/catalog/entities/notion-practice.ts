import { createHash } from "node:crypto"
import { Answer } from "../../assessment/entities/answer.ts"
import { Question } from "../../assessment/entities/question.ts"
import { QuestionRules } from "./question-rules.ts"
import { charLength, type Hash, isHash, presence, squish, strip, toArray, toText } from "./ruby-text.ts"

/** Le chemin « $ » est l'entraînement lui-même. */
export type PracticeViolation = readonly [path: string, code: string, params: Hash]

const QUESTIONS = { min: 1, max: 6 } as const
const STATEMENT_MAX = 1_200
const FORBIDDEN_KEYS = ["points", "image", "criteria"] as const
/** Les types dont les réponses montrées ne sont pas la solution. */
const SHOWS_ANSWERS: readonly unknown[] = ["choice", "select", "ordering", "matching"]

/** L'exercice d'entraînement facultatif d'une notion (ADR-0119, §4 et §6). */
export class NotionPractice {
  static readonly QUESTIONS = QUESTIONS
  static readonly STATEMENT_MAX = STATEMENT_MAX

  readonly statement: string
  /** id = position (0 à n − 1), jamais en base. */
  readonly questions: readonly Question[]
  /** L'empreinte de version. */
  readonly digest: string

  constructor(input: { statement: string; questions: readonly Question[]; digest: string }) {
    this.statement = input.statement
    this.questions = input.questions
    this.digest = input.digest
  }

  static fromRaw(raw: unknown): NotionPractice | null {
    if (!isHash(raw)) return null
    return new NotionPractice({
      statement: strip(toText(raw.statement)),
      digest: NotionPractice.digestOf(raw),
      questions: toArray(raw.questions).filter(isHash).map(questionFrom),
    })
  }

  /** Les 16 premiers caractères du SHA-256 du JSON canonique, clés triées à tous les niveaux : jsonb ne garde pas l'ordre du fichier. */
  static digestOf(raw: Hash): string {
    return createHash("sha256").update(canonicalJson(raw)).digest("hex").slice(0, 16)
  }

  /** Vide si l'entraînement est conforme. Ne lève jamais. Chaque question suit les règles de structure des exercices notés (Question). */
  static errorsFor(raw: unknown): PracticeViolation[] {
    if (!isHash(raw)) return [violation("$", "schema")]

    const questions = Array.isArray(raw.questions) ? raw.questions : []
    return [
      ...statementErrors(raw.statement),
      ...(questions.length >= QUESTIONS.min && questions.length <= QUESTIONS.max ? [] : [violation("questions", "invalid_count")]),
      ...questions.flatMap((question, index) => questionErrors(question, `questions[${index}]`)),
    ]
  }

  with(changes: { questions: readonly Question[] }): NotionPractice {
    return new NotionPractice({ statement: this.statement, digest: this.digest, questions: changes.questions })
  }

  /**
   * Copie montrable avant « Vérifier » : ni correct, ni corrigé, ni valeur attendue. Les types dont les réponses sont la solution
   * (chiffré, trous, rédigé, cahier) perdent leurs réponses ; les propositions d'une liste ou d'un QCM gardent leur texte.
   */
  withoutCorrection(): NotionPractice {
    return this.with({
      questions: this.questions.map((question) => {
        const hidden = question.withoutCorrection().with({ explanation: null })
        return SHOWS_ANSWERS.includes(question.kindName) ? hidden : hidden.with({ answers: [] })
      }),
    })
  }
}

const violation = (path: string, code: string, params: Hash = {}): PracticeViolation => [path, code, params]

/** Écrit à la main : un objet JavaScript remettrait en tête ses clés numériques. */
const canonicalJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`
  if (!isHash(value)) return JSON.stringify(value)
  const keys = Object.keys(value).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`
}

const trimmed = (value: unknown): string | null => presence(strip(toText(value)))
const textOrNull = (value: unknown): string | null => (value == null ? null : toText(value))
const numberOrNull = (value: unknown): number | null => (typeof value === "number" ? value : null)

/** Comme l'écrit QuestionNode.fromImport : hors choix et liste, chaque élément est juste. */
const questionFrom = (raw: Hash, index: number): Question => {
  const questionType = toText(raw.question_type)
  const isChoice = ["choice", "select"].includes(Question.kindNameFor(questionType) ?? "")
  const answers = toArray(raw.answers)
    .filter(isHash)
    .map(
      (answer, rank) =>
        new Answer({
          id: rank,
          position: rank + 1,
          content: strip(toText(answer.content)),
          correct: !isChoice || QuestionRules.isCorrect(answer),
          matchContent: trimmed(answer.match),
          blank: numberOrNull(answer.blank) ?? 0,
        }),
    )
  return new Question({
    id: index,
    position: index + 1,
    content: strip(toText(raw.content)),
    explanation: trimmed(raw.explanation),
    questionType,
    answers,
    numericTolerance: numberOrNull(raw.tolerance),
    unit: trimmed(raw.unit),
    starter: trimmed(raw.starter),
    hint: trimmed(raw.hint),
  })
}

const statementErrors = (statement: unknown): PracticeViolation[] => {
  if (statement == null) return []
  if (typeof statement !== "string") return [violation("statement", "schema")]
  return charLength(statement) > STATEMENT_MAX ? [violation("statement", "too_long")] : []
}

const questionErrors = (raw: unknown, path: string): PracticeViolation[] => {
  if (!isHash(raw)) return [violation(path, "schema")]

  const shape = shapeErrors(raw, path)
  return [
    ...FORBIDDEN_KEYS.filter((key) => Object.hasOwn(raw, key)).map((key) => violation(`${path}.${key}`, "invalid_value")),
    ...textErrors(raw, path),
    // Tant que types et bornes ne tiennent pas, la structure n'est pas jugée : elle lirait un type inattendu.
    ...(shape.length > 0 ? shape : structureErrors(raw, path)),
  ]
}

const shapeErrors = (raw: Hash, path: string): PracticeViolation[] => {
  const faults: [key: string, code: string | null][] = [
    ["question_type", isKnownType(raw.question_type) ? null : "invalid_value"],
    ["hint", QuestionRules.hintFault(raw.hint)],
    ["tolerance", raw.tolerance == null || Number.isFinite(raw.tolerance) ? null : "schema"],
    ...(["unit", "starter"] as const).map((key): [string, string | null] => [key, isTextOrNull(raw[key]) ? null : "schema"]),
  ]
  return [...faults.flatMap(([key, code]) => (code === null ? [] : [violation(`${path}.${key}`, code)])), ...answersShapeErrors(raw, path)]
}

const isKnownType = (type: unknown): boolean => typeof type === "string" && Question.kindFor(type) !== null
const isTextOrNull = (value: unknown): boolean => value == null || typeof value === "string"

const answersShapeErrors = ({ answers }: Hash, path: string): PracticeViolation[] => {
  if (!Array.isArray(answers) || !answers.every(isHash)) return [violation(`${path}.answers`, "schema")]
  return answers.flatMap(({ blank }, index) => {
    const code = QuestionRules.blankFault(blank)
    return code === null ? [] : [violation(`${path}.answers[${index}].blank`, code)]
  })
}

/** Énoncé non vide, corrigé de 20 à 2 000 caractères, propositions non vides. */
const textErrors = (raw: Hash, path: string): PracticeViolation[] => {
  const explanation = QuestionRules.explanationFault(raw.explanation)
  return [
    ...(squish(toText(raw.content)) === "" ? [violation(`${path}.content`, "blank")] : []),
    ...(explanation === null ? [] : [violation(`${path}.explanation`, ...explanation)]),
    ...toArray(raw.answers).flatMap((answer, index) =>
      isHash(answer) && squish(toText(answer.content)) === "" ? [violation(`${path}.answers[${index}].content`, "blank")] : [],
    ),
  ]
}

const structureErrors = (raw: Hash, path: string): PracticeViolation[] => {
  const questionType = toText(raw.question_type)
  const answers = toArray(raw.answers).filter(isHash)
  const rules = Question.structureErrorsFor({
    questionType,
    answers: answers.map((answer) => ({
      content: textOrNull(answer.content),
      correct: QuestionRules.isCorrect(answer),
      matchContent: trimmed(answer.match),
      blank: numberOrNull(answer.blank) ?? 0,
    })),
    content: toText(raw.content),
    numericTolerance: numberOrNull(raw.tolerance),
    explanation: textOrNull(raw.explanation),
    unit: textOrNull(raw.unit),
    starter: textOrNull(raw.starter),
  }).map((rule): [rule: string, key: string] => [rule, QuestionRules.keyFor(rule)])
  if (raw.tolerance != null && questionType !== "numeric") rules.push(["tolerance_not_allowed", "tolerance"])
  if (questionType !== "matching" && answers.some(({ match }) => match != null)) rules.push(["match_not_allowed", "answers"])
  return rules.map(([rule, key]) => violation(`${path}.${key}`, "question_structure", { rule }))
}
