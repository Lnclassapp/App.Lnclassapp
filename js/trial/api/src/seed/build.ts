import { createHash } from "node:crypto"
import type { Figure, LessonCard, PackAnswer, PackQuestion, QuestionKind } from "@lnclass/trial-contract"
import { withMath } from "./math.ts"

/** Les propositions restent en texte simple, sans balise : elles s'affichent pareil lues en texte ou en HTML. */
type Draft = Omit<PackQuestion, "id" | "display"> & { shuffled: boolean }
export type SeedExercise = { public_id: string; title: string; subject: string; questions: PackQuestion[] }
export type SeedLesson = Omit<LessonCard, "exercise_public_id"> & { html: string; exercise: SeedExercise }

type Texts = { content: string; explanation: string; points?: string }

const ORDER_MATTERS: readonly QuestionKind[] = ["ordering", "matching"]

function draft(kind: QuestionKind, question_type: string, texts: Texts, answers: PackAnswer[], extra: Partial<Draft> = {}): Draft {
  return {
    question_type,
    kind,
    content: withMath(texts.content),
    explanation: withMath(texts.explanation),
    points: texts.points ?? "1.0",
    unit: null,
    numeric_tolerance: null,
    answers,
    figure: null,
    shuffled: false,
    ...extra,
  }
}

const answer = (position: number, content: string, correct: boolean, blank = 0, match_content: string | null = null): PackAnswer => ({
  position,
  content,
  match_content,
  correct,
  blank,
})

export function choice(
  type: "true_false" | "single_choice" | "multiple_correct_2" | "multiple_correct_3",
  texts: Texts,
  right: string[],
  wrong: string[],
) {
  const answers = [...right, ...wrong].map((content, index) => answer(index + 1, content, index < right.length))
  return draft("choice", type, texts, answers, { shuffled: true })
}

export function ordering(texts: Texts, steps: string[]) {
  const answers = steps.map((step, index) => answer(index + 1, step, false))
  return draft("ordering", "ordering", texts, answers, { shuffled: true })
}

export function matching(texts: Texts, pairs: [string, string][]) {
  const answers = pairs.map(([left, right], index) => answer(index + 1, left, false, 0, right))
  return draft("matching", "matching", texts, answers, { shuffled: true })
}

/** Une liste par case (`___`) ; la première proposition de chaque liste est la bonne. */
export function select(texts: Texts, ...blanks: string[][]) {
  const answers = blanks.flatMap((options, blank) => options.map((content, index) => ({ content, correct: index === 0, blank })))
  const placed = answers.map((item, index) => answer(index + 1, item.content, item.correct, item.blank))
  return draft("select", "select", texts, placed, { shuffled: true })
}

export function fillBlank(texts: Texts, accepted: string[]) {
  const answers = accepted.map((content, index) => answer(index + 1, content, true))
  return draft("fill_blank", "fill_blank", texts, answers)
}

/** Une valeur attendue par case. */
export function numeric(texts: Texts, values: string[], extra: { unit?: string; tolerance?: string; figure?: Figure } = {}) {
  const answers = values.map((value, blank) => answer(blank + 1, value, true, blank))
  return draft("numeric", "numeric", texts, answers, {
    unit: extra.unit ?? null,
    numeric_tolerance: extra.tolerance ?? null,
    figure: extra.figure ?? null,
  })
}

export const written = (texts: Texts) => draft("written", "written", texts, [])

export function exercise(firstId: number, card: { public_id: string; title: string; subject: string }, drafts: Draft[]): SeedExercise {
  const questions = drafts.map(({ shuffled, ...question }, index) => {
    const id = firstId + index
    return { id, ...question, display: shuffled ? displayOrder(card.public_id, id, question) : [] }
  })
  return { ...card, questions }
}

// Un mélange fixe : le même à chaque db:reset, pour que les paquets déjà sur un téléphone restent valables.
function displayOrder(exerciseId: string, questionId: number, { kind, answers }: Pick<PackQuestion, "kind" | "answers">): number[] {
  const weight = (rank: number) => createHash("sha256").update(`${exerciseId}:${questionId}:${rank}`).digest("hex")
  const ranks = answers.map((_, rank) => rank).sort((a, b) => (weight(a) < weight(b) ? -1 : 1))
  const givesTheSolution = ORDER_MATTERS.includes(kind) && ranks.every((rank, index) => rank === index)
  return givesTheSolution ? [...ranks.slice(1), 0] : ranks
}
