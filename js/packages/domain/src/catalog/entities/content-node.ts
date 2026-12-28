import { Exercise } from "../../assessment/entities/exercise.ts"
import { Question } from "../../assessment/entities/question.ts"
import { Course } from "./course.ts"
import { Essential } from "./essential.ts"
import { Figure } from "./figure.ts"
import { ImportError, type ImportErrorParams } from "./import-error.ts"
import { NotionPractice } from "./notion-practice.ts"
import { NotionSheet } from "./notion-sheet.ts"
import { QuestionRules } from "./question-rules.ts"
import { charLength, type Hash, isHash, presence, squish, strip, toArray, toText } from "./ruby-text.ts"
import { StatementBlocks } from "./statement-blocks.ts"
import type { TaxonomyLookup } from "./taxonomy-lookup.ts"

const QUESTIONS_MIN = 5
const QUESTIONS_MAX = 30
const EXERCISE_TYPES: readonly unknown[] = Exercise.TYPES

/** Validateurs des cours, notions et exercices importés, partagés par les imports de contenu. Clés JSON de l'ancienne application. */
export const ContentNode = {
  HINT_MAX: QuestionRules.HINT_MAX,
  BLANK_RANGE: QuestionRules.BLANKS,
  EXPLANATION_RANGE: QuestionRules.EXPLANATION,
  QUESTIONS_MIN,
  QUESTIONS_MAX,
  STATEMENT_BLOCK_TYPES: StatementBlocks.TYPES,
  STATEMENT_BLOCKS_MAX: StatementBlocks.MAX,

  /** La clé status est ignorée : tout naît brouillon. */
  validateExercise(hash: unknown, { path }: { path: string }): ImportError[] {
    if (!isHash(hash)) return [error(path, "schema")]

    const questions = toArray(hash.questions)
    return [
      ...textErrors(hash, "title", path, { max: Exercise.TITLE_MAX }),
      ...(EXERCISE_TYPES.includes(hash.exercise_type)
        ? []
        : [error(`${path}.exercise_type`, "invalid_value", { value: hash.exercise_type ?? null })]),
      ...statementBlocksErrors(hash.statement_blocks, path),
      ...(questions.length === 0 ? [error(`${path}.questions`, "blank")] : []),
      ...questions.flatMap((question, index) => questionErrors(question, `${path}.questions[${index}]`)),
    ]
  },

  /** Format 3 (ADR-0116 §4.1) : la leçon sans ses enfants, qu'ImportCourseTree valide un à un. */
  validateLesson(hash: unknown, { path, lookup }: { path: string; lookup: TaxonomyLookup }): ImportError[] {
    if (!isHash(hash)) return [error(path, "schema")]
    return [
      ...textErrors(hash, "name", path, { max: Course.NAME_MAX }),
      ...textErrors(hash, "subtitle", path, { max: Course.SUBTITLE_MAX, isRequired: false }),
      ...taxonomyErrors(hash, path, lookup),
    ]
  },

  /** Une notion v3 : son nom, sa fiche au gabarit et son entraînement facultatif. La figure citée et l'exercice sont vérifiés à part. */
  validateNotion(hash: unknown, { path }: { path: string }): ImportError[] {
    if (!isHash(hash)) return [error(path, "schema")]
    return [
      ...textErrors(hash, "name", path, { max: Essential.NAME_MAX }),
      ...NotionSheet.errorsFor(hash).map(([subPath, code]) => error(`${path}.${subPath}`, code)),
      ...ContentNode.practiceErrors(hash.practice, `${path}.practice`),
    ]
  },

  practiceErrors: (practice: unknown, path: string): ImportError[] =>
    practice == null ? [] : NotionPractice.errorsFor(practice).map((found) => located(path, found)),

  /** Les figures de la leçon : chacune valide (Figure), clés uniques. */
  validateFigures(figures: unknown, path: string): ImportError[] {
    if (!Array.isArray(figures)) return []

    const seen = new Set<string>()
    return figures.flatMap((figure: unknown, index) => {
      const figurePath = `${path}.figures[${index}]`
      const errors = Figure.errorsFor(figure).map((found) => located(figurePath, found))
      const key = isHash(figure) && typeof figure.key === "string" ? figure.key : null
      if (key === null) return errors
      if (seen.has(key)) return [...errors, error(`${figurePath}.key`, "figure_invalid", { param: "key" })]
      seen.add(key)
      return errors
    })
  },

  /** Une figure citée par une notion ou un exercice doit être dans la leçon. */
  validateFigureCitation(key: unknown, keys: Iterable<unknown>, path: string): ImportError[] {
    return toText(key) === "" || [...keys].includes(key) ? [] : [error(path, "figure_missing", { key: toText(key) })]
  },

  /** Un exercice v3 : les règles de l'exercice, 5 à 30 questions et la correction rédigée de chaque question. */
  validateExerciseV3(hash: unknown, { path }: { path: string }): ImportError[] {
    const errors = ContentNode.validateExercise(hash, { path })
    if (!isHash(hash)) return errors

    const key = `${path}.questions`
    const questions = toArray(hash.questions)
    const count = questions.length
    const explanations = questions.flatMap((question, index) => explanationErrors(question, `${key}[${index}].explanation`))
    if (count >= QUESTIONS_MIN) return [...errors, ...(count > QUESTIONS_MAX ? [error(key, "invalid_count")] : []), ...explanations]

    // Aucune question : « trop peu », pas « vide ».
    const kept = errors.filter((found) => !(found.path === key && found.code === "blank"))
    const title = squish(toText(hash.title))
    return [...kept, error(key, "too_few_questions", { title, count, min: QUESTIONS_MIN }), ...explanations]
  },
}

const error = (path: string, code: string, params: ImportErrorParams = {}): ImportError => new ImportError({ path, code, params })
/** Une erreur de Figure ou de NotionPractice, « $ » pour l'élément lui-même. */
const located = (path: string, [subPath, code, params]: readonly [string, string, ImportErrorParams]): ImportError =>
  error(subPath === "$" ? path : `${path}.${subPath}`, code, params)

const explanationErrors = (question: unknown, key: string): ImportError[] => {
  const fault = isHash(question) ? QuestionRules.explanationFault(question.explanation) : null
  return fault === null ? [] : [error(key, ...fault)]
}

/** ADR-0115, menace I9 : le sujet en blocs est lu comme un fichier hostile avant d'être écrit. Une liste vide vaut l'absence de blocs. */
const statementBlocksErrors = (blocks: unknown, path: string): ImportError[] => {
  const key = `${path}.statement_blocks`
  return StatementBlocks.errors(blocks).map(({ position, reason, detail }) => {
    if (position === null) return error(key, "schema")
    if (reason === "unknown_type") return error(`${key}[${position - 1}].type`, "invalid_value", { value: detail })
    return error(`${key}[${position - 1}]`, "invalid_value", { value: `${reason} : ${detail}` })
  })
}

const questionErrors = (hash: unknown, path: string): ImportError[] => {
  if (!isHash(hash)) return [error(path, "schema")]

  const answers = toArray(hash.answers)
  if (!answers.every(isHash)) return [error(`${path}.answers`, "schema")]

  const typing = typingErrors(hash, answers, path)
  return [
    ...textErrors(hash, "content", path),
    ...answers.flatMap((answer, index) => textErrors(answer, "content", `${path}.answers[${index}]`)),
    ...(typing.length > 0
      ? typing
      : [...misplacedKeys(hash, answers, path), ...structureErrors(hash, answers, path), ...imageErrors(hash.image, path)]),
  ]
}

/** Le schéma a déjà vérifié ces formes ; revérifiées pour ne jamais lire un type inattendu si on l'appelle sans lui (ADR-0115). */
const typingErrors = (hash: Hash, answers: readonly Hash[], path: string): ImportError[] => {
  const { points, criteria } = hash
  const hint = QuestionRules.hintFault(hash.hint)
  const schema = (isRefused: boolean, key: string): ImportError[] => (isRefused ? [error(`${path}.${key}`, "schema")] : [])
  return [
    ...schema(points != null && !Number.isFinite(points), "points"),
    ...["unit", "starter"].flatMap((key) => schema(hash[key] != null && typeof hash[key] !== "string", key)),
    ...schema(criteria != null && !(Array.isArray(criteria) && criteria.every((item) => typeof item === "string")), "criteria"),
    ...(hint === null ? [] : [error(`${path}.hint`, hint)]),
    ...answers.flatMap(({ blank }, index) => {
      const code = QuestionRules.blankFault(blank)
      return code === null ? [] : [error(`${path}.answers[${index}].blank`, code)]
    }),
  ]
}

/** ADR-0105 §4.6 : le schéma a vérifié la forme et la longueur ; une description faite d'espaces n'en est pas une. */
const imageErrors = (image: unknown, path: string): ImportError[] =>
  isHash(image) && typeof image.description === "string" ? textErrors(image, "description", `${path}.image`) : []

/** ADR-0091 §4.5 : tolerance n'a de sens que pour un nombre, match que pour relier ; ailleurs, une clé ignorée tromperait l'équipe. */
const misplacedKeys = (hash: Hash, answers: readonly Hash[], path: string): ImportError[] => {
  const refuse = (key: string, rule: string) => [error(`${path}.${key}`, "question_structure", { rule })]
  return [
    ...(hash.tolerance != null && hash.question_type !== "numeric" ? refuse("tolerance", "tolerance_not_allowed") : []),
    ...answers.flatMap(({ match }, index) =>
      match != null && hash.question_type !== "matching" ? refuse(`answers[${index}].match`, "match_not_allowed") : [],
    ),
  ]
}

const structureErrors = (hash: Hash, answers: readonly Hash[], path: string): ImportError[] => {
  const type = hash.question_type
  const rules = Question.structureErrorsFor({
    questionType: typeof type === "string" ? type : null,
    answers: answers.map((answer) => ({
      content: textOrNull(answer.content),
      correct: QuestionRules.isCorrect(answer),
      matchContent: presence(strip(toText(answer.match))),
      blank: numberOrNull(answer.blank) ?? 0,
    })),
    content: toText(hash.content),
    numericTolerance: numberOrNull(hash.tolerance),
    explanation: textOrNull(hash.explanation),
    points: numberOrNull(hash.points) ?? 1,
    unit: textOrNull(hash.unit),
    starter: textOrNull(hash.starter),
    criteria: toArray(hash.criteria).map(toText),
  })
  if (rules[0] === "unknown_question_type") return [error(`${path}.question_type`, "invalid_value", { value: type ?? null })]
  return rules.map((rule) => error(`${path}.${QuestionRules.keyFor(rule)}`, "question_structure", { rule }))
}

const textOrNull = (value: unknown): string | null => (value == null ? null : toText(value))
const numberOrNull = (value: unknown): number | null => (typeof value === "number" ? value : null)

const taxonomyErrors = (hash: Hash, path: string, lookup: TaxonomyLookup): ImportError[] => {
  const level = lookup.resolveLevel(textOrNull(hash.level_name))
  const material = lookup.resolveMaterial(textOrNull(hash.material_name))
  return [
    ...(level === null ? [error(`${path}.level_name`, "unknown_level", { value: hash.level_name ?? null })] : []),
    ...(material === null ? [error(`${path}.material_name`, "unknown_material", { value: hash.material_name ?? null })] : []),
    ...seriesErrors(hash.series_name, `${path}.series_name`, lookup, level?.id ?? null),
  ]
}

/** Une série est facultative ; donnée, elle doit exister et être liée au niveau. */
const seriesErrors = (name: unknown, path: string, lookup: TaxonomyLookup, levelId: number | null): ImportError[] => {
  if (strip(toText(name)) === "") return []

  const series = lookup.resolveSeries(toText(name))
  if (series === null) return [error(path, "unknown_series", { value: name })]
  return levelId === null || lookup.isPair(levelId, series.id) ? [] : [error(path, "series_not_allowed", { value: name })]
}

const textErrors = (
  hash: Hash,
  key: string,
  path: string,
  { max = null, isRequired = true }: { max?: number | null; isRequired?: boolean } = {},
): ImportError[] => {
  const value = squish(toText(hash[key]))
  if (value === "") return isRequired ? [error(`${path}.${key}`, "blank")] : []
  return max !== null && charLength(value) > max ? [error(`${path}.${key}`, "too_long", { max })] : []
}
