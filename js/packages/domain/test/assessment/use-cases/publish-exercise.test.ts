import { expect, test } from "vitest"
import type { ExerciseFields } from "../../../src/assessment/entities/exercise.ts"
import type { QuestionFields } from "../../../src/assessment/entities/question.ts"
import { PublishExercise } from "../../../src/assessment/use-cases/publish-exercise.ts"
import { ManageContentPolicy } from "../../../src/catalog/policies/manage-content-policy.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { ContentImage } from "../../../src/shared/content-image.ts"
import { actor, codeOf, EXERCISE, exercise, FakeAudit, FakeExercises, FakeTransaction, okValue, question, refusal } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")

function setup(fields: Partial<ExerciseFields> = {}, second: Partial<QuestionFields> = {}) {
  const rows = [
    [1, "A", true],
    [2, "B", false],
  ] as const
  const questions = [question(3, "single_choice", rows), question(4, "single_choice", rows, second)]
  const exercises = new FakeExercises(exercise(questions, { status: "draft", ...fields }))
  const auditLog = new FakeAudit()
  const transaction = new FakeTransaction()
  const useCase = new PublishExercise({ exercises, auditLog, transaction, policy: new ManageContentPolicy(), clock: fixedClock(NOW) })
  const publish = (someone = actor("team"), publicId = EXERCISE) => useCase.call({ actor: someone, publicId })
  return { exercises, auditLog, transaction, publish }
}

test("publie un brouillon complet dont la fiche essentielle est publiée, et le journalise", async () => {
  const { exercises, auditLog, transaction, publish } = setup()
  expect(okValue(await publish())?.status).toBe("published")
  expect(exercises.transitions).toEqual([[40, "published", NOW]])
  expect(auditLog.entries).toEqual([
    { action: "content.published", actorId: 7, at: NOW, subjectType: "Exercise", subjectId: 40, metadata: { public_id: EXERCISE } },
  ])
  expect(transaction.calls).toBe(1)
})

test("un exercice archivé se republie", async () => {
  expect((await setup({ status: "archived" }).publish()).ok).toBe(true)
})

test.each([
  ["sans question", { questions: [] }, "not_publishable"],
  ["fiche essentielle non publiée", { parentsPublished: false }, "parent_not_published"],
  ["déjà publié", { status: "published" }, "transition_not_allowed"],
] as const)("%s : conflit, rien n'est écrit", async (_, fields, code) => {
  const { exercises, auditLog, publish } = setup(fields)
  expect(refusal(await publish())).toEqual(["conflict", { base: [code] }])
  expect([exercises.transitions, auditLog.entries]).toEqual([[], []])
})

test("la question 2 attend son image : conflit numéroté, rien n'est écrit", async () => {
  const { exercises, auditLog, publish } = setup({}, { imageDescription: "Un circuit simple" })
  expect(refusal(await publish())).toEqual(["conflict", { base: ["image_missing"], number: ["2"] }])
  expect([exercises.transitions, auditLog.entries]).toEqual([[], []])
})

test("une image sans texte de remplacement bloque ; avec son texte, l'exercice se publie", async () => {
  const withAlt = (alt: string) => ({ imageDescription: "Un circuit", image: new ContentImage({ publicId: "ImAgE000000001", alt }) })
  expect(refusal(await setup({}, withAlt(" ")).publish())).toEqual(["conflict", { base: ["image_alt_blank"], number: ["2"] }])
  expect((await setup({}, withAlt("Un circuit simple")).publish()).ok).toBe(true)
})

test("hors équipe, refus ; un exercice inconnu est introuvable", async () => {
  const { exercises, publish } = setup()
  expect(codeOf(await publish(actor("teacher", { schoolId: 3 })))).toBe("forbidden")
  expect(codeOf(await publish(actor("team"), "inconnu"))).toBe("not_found")
  expect(exercises.transitions).toEqual([])
})
