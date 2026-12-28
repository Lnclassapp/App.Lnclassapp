import { expect, test } from "vitest"
import { SubmitAttemptPolicy } from "../../../src/assessment/policies/submit-attempt-policy.ts"
import { OpenHint } from "../../../src/assessment/use-cases/open-hint.ts"
import {
  actor,
  codeOf,
  exercise,
  FakeExercises,
  FakeSessions,
  FakeTransaction,
  okValue,
  question,
  SESSION,
  session,
  student,
} from "../fakes.ts"

// ADR-0120 (questions à plusieurs cases §4) : l'ouverture d'un indice est enregistrée une seule fois, pour l'auteur d'une copie en cours.
const questions = [
  question(1, "numeric"),
  question(2, "numeric", [], { hint: "Pense au rapport." }),
  question(3, "numeric", [], { hint: "Le coefficient." }),
]

function setup(stored = session()) {
  const sessions = new FakeSessions(stored)
  const useCase = new OpenHint({
    sessions,
    exercises: new FakeExercises(exercise(questions)),
    policy: new SubmitAttemptPolicy(),
    transaction: new FakeTransaction(),
  })
  const open = (questionId: number, someone = student, publicId = SESSION) => useCase.call({ actor: someone, publicId, questionId })
  return { sessions, open, hinted: () => sessions.rows[0]?.hintedQuestionIds }
}

test("l'auteur d'une copie en cours ouvre l'indice : enregistré sous verrou, le texte est rendu", async () => {
  const { sessions, open, hinted } = setup()
  expect(okValue(await open(2))).toEqual({ questionId: 2, hint: "Pense au rapport." })
  expect(hinted()).toEqual([2])
  expect(sessions.calls).toEqual([["findByPublicId", true]])
})

test("deux ouvertures donnent une seule mention et le même texte", async () => {
  const { open, hinted } = setup()
  expect(okValue(await open(2))).toEqual(okValue(await open(2)))
  expect(hinted()).toEqual([2])
})

test.each([
  ["une question sans indice", 1, session(), student],
  ["une question d'un autre exercice", 999, session(), student],
  ["un exercice supprimé depuis l'ouverture de la copie", 2, session({ exerciseId: 41 }), student],
  ["une copie rendue", 2, session({ status: "completed" }), student],
  ["la copie d'un autre élève", 2, session({ studentId: 8 }), student],
  ["un enseignant", 2, session(), actor("teacher")],
])("%s : not_found, rien d'enregistré", async (_, questionId, stored, someone) => {
  const { open, hinted } = setup(stored)
  expect(codeOf(await open(questionId, someone))).toBe("not_found")
  expect(hinted()).toEqual([])
})

test("une copie introuvable : not_found", async () => {
  expect(codeOf(await setup().open(2, student, "nope"))).toBe("not_found")
})
