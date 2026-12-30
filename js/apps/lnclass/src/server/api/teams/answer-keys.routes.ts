import { ManageContentPolicy } from "@lnclass/domain/catalog/policies/manage-content-policy"
import type { AnswerKeyModel, AnswerKeyQuestion } from "#contracts/teams/answer-keys.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import {
  type AnswerKeyAnswerRow,
  type AnswerKeyExerciseRow,
  type AnswerKeyQuestionRow,
  LessonAnswerKeyQuery,
} from "#server/infrastructure/catalog/queries/lesson-answer-key-query.ts"

const WITH_BLANKS: readonly (string | null)[] = ["numeric", "fill_blank", "select"]

function blanksOf({ kindName, answers }: AnswerKeyQuestionRow): AnswerKeyAnswerRow[][] {
  if (!WITH_BLANKS.includes(kindName)) return [answers]
  const groups = [...Map.groupBy(answers, ({ blank }) => blank)].sort(([left], [right]) => left - right).map(([, group]) => group)
  return groups.length > 1 ? groups : [answers]
}

const questionModel = (question: AnswerKeyQuestionRow): AnswerKeyQuestion => {
  const { position, content, kindName, unit, numericTolerance, explanation, hint } = question
  return {
    position,
    content,
    kind: kindName,
    unit,
    tolerance: numericTolerance !== null && numericTolerance > 0 ? String(numericTolerance).replace(".", ",") : null,
    explanation,
    hint,
    blanks: blanksOf(question).map((group) =>
      group.map((answer) => ({ content: answer.content, matchContent: answer.matchContent, correct: answer.correct })),
    ),
  }
}

const exerciseModel = ({ publicId, title, essentialName, statement, statementBlocks, figure, questions }: AnswerKeyExerciseRow) => ({
  publicId,
  title,
  essentialName,
  statement,
  statementBlocks: Array.isArray(statementBlocks) ? statementBlocks : [],
  figure: figure && { kind: figure.kind, params: figure.params, controls: figure.controls, description: figure.description },
  questions: questions.map(questionModel),
})

export default (router: Router): void => {
  // Tout autre acteur que l'équipe lit « introuvable », comme pour une leçon inconnue : le corrigé ne se laisse pas deviner.
  router.get("/api/teams/courses/:slug/answer-key", signedIn(), async (c) => {
    if (!new ManageContentPolicy().call({ actor: c.var.actor }).ok) return notFound(c)
    const key = await new LessonAnswerKeyQuery().call({ courseSlug: c.req.param("slug") })
    if (key === null) return notFound(c)
    const { courseSlug, courseName, status, questionsCount, exercises } = key
    return c.json<AnswerKeyModel>({ courseSlug, courseName, status, questionsCount, exercises: exercises.map(exerciseModel) })
  })
}
