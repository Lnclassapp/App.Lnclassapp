import type { Answer } from "../../assessment/entities/answer.ts"
import { AnswerShuffle } from "../../assessment/entities/answer-shuffle.ts"
import type { Question, QuestionKindName } from "../../assessment/entities/question.ts"
import type { QuestionResponse } from "../../assessment/entities/question-kinds/question-kind.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { NotionPractice } from "./notion-practice.ts"
import { firstChars, type Hash, isBlank, isHash, parseInteger, strip, toArray, toText } from "./ruby-text.ts"

const TEXT_MAX = 200

export type Verdict = "correct" | "wrong" | "blank"

/** verdicts : un par case, [] pour une réponse rédigée ou un cahier ; expected : la bonne réponse de chaque case, en texte. */
export type QuestionResult = {
  readonly number: number
  readonly kindName: QuestionKindName | null
  readonly verdicts: readonly Verdict[]
  readonly expected: readonly string[]
  readonly explanation: string | null
}

/**
 * status : incomplete vaut une case vide et aucune fausse ; done, sans question corrigée. practice : l'entraînement tel que la fiche le
 * montre (PracticeGrading.shown).
 */
export type Check = {
  readonly questions: readonly QuestionResult[]
  readonly status: "all_correct" | "some_wrong" | "incomplete" | "done"
  readonly practice: NotionPractice
  readonly notionName: string
}

type Notion = { readonly name: string; readonly practice: NotionPractice }

/** Corrige la notion déjà autorisée par le parcours connecté ou le pilote public (ADR-0119, ADR-0152). */
export class PracticeGrading {
  static readonly TEXT_MAX = TEXT_MAX

  /** Les 31 derniers bits de l'empreinte. */
  static seed(digest: string): number {
    return Number.parseInt(digest.slice(-8), 16) & 0x7fffffff
  }

  /**
   * Les identifiants des propositions dans l'ordre où la fiche les montre, et où l'indice d'affichage les désigne. La solution d'un ordre
   * ou d'un relier n'est jamais donnée telle quelle.
   */
  static displayIds(digest: string, question: Question): number[] {
    const avoid = question.kindName === "ordering" || question.kindName === "matching" ? question.idsByPosition : null
    return AnswerShuffle.for({ sessionId: PracticeGrading.seed(digest), questionId: question.id, ids: question.answerIds, avoid })
  }

  /** La bonne réponse de chaque case, en texte : le corrigé qui suit « Vérifier » et celui de l'équipe. */
  static expectedFor(question: Question): string[] {
    const inOrder = () => [...question.answers].sort((a, b) => a.position - b.position)
    switch (question.kindName) {
      case "written":
      case "notebook":
        return []
      case "ordering":
        return [contentsOf(inOrder(), " → ")]
      case "matching":
        return [
          inOrder()
            .map(({ content, matchContent }) => `${content} → ${matchContent ?? ""}`)
            .join(" ; "),
        ]
      case "choice":
        return [
          contentsOf(
            question.answers.filter(({ correct }) => correct),
            " ; ",
          ),
        ]
      default:
        return blanksOf(question).map((blank) => accepted(question, blank))
    }
  }

  /** L'entraînement montrable avant « Vérifier » : ni explication, ni réponse, ni correct, les propositions dans l'ordre de displayIds. */
  static shown(practice: NotionPractice): NotionPractice {
    const hidden = practice.withoutCorrection()
    return hidden.with({
      questions: hidden.questions.map((question) => {
        const byId = new Map(question.answers.map((answer) => [answer.id, answer]))
        return question.with({ answers: PracticeGrading.displayIds(practice.digest, question).flatMap((id) => byId.get(id) ?? []) })
      }),
    })
  }

  /** Refus : conflict { base: ["changed"] } si l'entraînement a changé depuis l'affichage. */
  call({ notion, digest, responses }: { notion: Notion; digest: string; responses: unknown }): Result<Check> {
    const { practice, name } = notion
    if (practice.digest !== digest) return failure("conflict", { base: ["changed"] })

    const questions = practice.questions.map((question) =>
      resultOf(question, verdictsFor(question, digest, isHash(responses) ? hashOf(responses[String(question.id)]) : {})),
    )
    return success({ questions, status: statusOf(questions), practice: PracticeGrading.shown(practice), notionName: name })
  }

  /** Relit le corrigé déjà débloqué, sans juger une nouvelle réponse. */
  correction({ notion: { practice, name } }: { notion: Notion }): Check {
    return {
      questions: practice.questions.map((question) => resultOf(question, [])),
      status: "done",
      practice: PracticeGrading.shown(practice),
      notionName: name,
    }
  }
}

const hashOf = (value: unknown): Hash => (isHash(value) ? value : {})
const contentsOf = (answers: readonly Answer[], separator: string): string => answers.map(({ content }) => content).join(separator)
const blanksOf = (question: Question): number[] => Array.from({ length: question.blanks }, (_, blank) => blank)

const accepted = (question: Question, blank: number): string => {
  const answers = question.answers.filter((answer) => answer.blank === blank && (question.kindName !== "select" || answer.correct))
  const text = contentsOf(answers, " / ")
  return isBlank(question.unit) ? text : `${text} ${question.unit}`
}

const resultOf = (question: Question, verdicts: readonly Verdict[]): QuestionResult => ({
  number: question.position,
  kindName: question.kindName,
  verdicts,
  expected: PracticeGrading.expectedFor(question),
  explanation: question.explanation,
})

const verdictsFor = (question: Question, digest: string, input: Hash): Verdict[] => {
  switch (question.kindName) {
    case "written":
    case "notebook":
      return []
    case "numeric":
    case "fill_blank":
      return textVerdicts(question, hashOf(input.blanks))
    case "select":
      return selectVerdicts(question, digest, hashOf(input.blanks))
    case "choice":
      return [choiceVerdict(question, digest, input.ids)]
    default:
      return [orderVerdict(question, digest, input.order)]
  }
}

const judge = (question: Question, response: QuestionResponse): Verdict =>
  question.isWellFormed(response) && question.isCorrect(response) ? "correct" : "wrong"

/** Une saisie vide est « à compléter » ; une seule case est jugée par la règle de la copie, plusieurs par la règle de chaque case. */
const textVerdicts = (question: Question, given: Hash): Verdict[] => {
  const texts = blanksOf(question).map((blank) => firstChars(toText(given[String(blank)]), TEXT_MAX))
  return caseVerdicts(
    question,
    texts,
    (text) => strip(text) === "",
    (text) => text,
  )
}

/** Chaque case est une liste déroulante : l'indice d'affichage de la proposition choisie, ou rien. */
const selectVerdicts = (question: Question, digest: string, given: Hash): Verdict[] => {
  const shuffled = PracticeGrading.displayIds(digest, question)
  // Rien si l'indice est vide, illisible ou hors des bornes.
  const picked = blanksOf(question).map((blank) => shuffled[indexOf(given[String(blank)]) ?? -1] ?? null)
  return caseVerdicts(
    question,
    picked,
    (id) => id === null,
    (id) => [id],
  )
}

const caseVerdicts = <Given extends string | number | null>(
  question: Question,
  given: readonly Given[],
  isEmpty: (value: Given) => boolean,
  responseOf: (value: Given) => QuestionResponse,
): Verdict[] => {
  if (question.blanks === 1) return given.map((value) => (isEmpty(value) ? "blank" : judge(question, responseOf(value))))

  const results = question.blankResults(given)
  return given.map((value, index) => (isEmpty(value) ? "blank" : results[index] ? "correct" : "wrong"))
}

const choiceVerdict = (question: Question, digest: string, ids: unknown): Verdict => {
  const indices = toArray(ids).map(indexOf)
  return indices.length === 0 ? "blank" : judgeIndices(question, digest, indices, AnswerShuffle.select)
}

/** Un rang laissé sur « Choisir » est une case à compléter ; un ordre qui n'est pas une permutation est faux. */
const orderVerdict = (question: Question, digest: string, order: unknown): Verdict => {
  const given = toArray(order).slice(0, question.answers.length)
  if (given.length < question.answers.length || given.some((value) => strip(toText(value)) === "")) return "blank"
  return judgeIndices(question, digest, given.map(indexOf), AnswerShuffle.pick)
}

/** Un indice illisible rend une réponse mal formée. */
const judgeIndices = (question: Question, digest: string, given: readonly (number | null)[], pick: typeof AnswerShuffle.pick): Verdict => {
  const indices = given.filter((index) => index !== null)
  return judge(question, indices.length === given.length ? pick(PracticeGrading.displayIds(digest, question), indices) : [])
}

const indexOf = (value: unknown): number | null => parseInteger(toText(value))

const statusOf = (results: readonly QuestionResult[]): Check["status"] => {
  const verdicts = results.flatMap((result) => result.verdicts)
  if (verdicts.length === 0) return "done"
  if (verdicts.includes("wrong")) return "some_wrong"
  return verdicts.includes("blank") ? "incomplete" : "all_correct"
}
