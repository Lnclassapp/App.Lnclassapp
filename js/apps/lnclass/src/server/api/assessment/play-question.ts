import type { PlayQuestion } from "#contracts/assessment/exercise-sessions.ts"
import type { SessionPlayQuestion } from "#server/infrastructure/assessment/queries/session-play-query.ts"

/** Une question à remplir pour l'écran : son numéro et des indices d'affichage, jamais un identifiant ni un barème (ADR-0091 §4.4, CA-17). */
export const playQuestion = (question: SessionPlayQuestion): PlayQuestion => ({
  number: question.number,
  kind: question.kindName ?? "choice",
  content: question.content,
  answers: question.answers.map(({ index, content, blank }) => ({ index, content, blank })),
  items: question.items.map(({ index, content }) => ({ index, content: content ?? "" })),
  prompts: question.prompts,
  image: question.image,
  unit: question.unit,
  starter: question.starter,
  blanks: question.blanks,
  expectedCount: question.kindName === "choice" ? question.expectedCount : null,
  counted: question.isCounted,
})
