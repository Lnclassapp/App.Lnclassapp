import { expect, test } from "vitest"
import { ArchiveExercise } from "../../../src/assessment/use-cases/archive-exercise.ts"
import { ManageContentPolicy } from "../../../src/catalog/policies/manage-content-policy.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import type { ContentStatus } from "../../../src/shared/content-status.ts"
import { actor, codeOf, EXERCISE, exercise, FakeAudit, FakeExercises, FakeTransaction, okValue, refusal } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")

function setup(status: ContentStatus = "published") {
  const exercises = new FakeExercises(exercise([], { status, parentsPublished: false }))
  const auditLog = new FakeAudit()
  const deps = { exercises, auditLog, transaction: new FakeTransaction(), policy: new ManageContentPolicy(), clock: fixedClock(NOW) }
  return { exercises, auditLog, useCase: new ArchiveExercise(deps) }
}
const team = actor("team")

test("archive un exercice publié, même sous une fiche essentielle dépubliée, et le journalise", async () => {
  const { exercises, auditLog, useCase } = setup()
  const archived = okValue(await useCase.call({ actor: team, publicId: EXERCISE }))

  expect(archived?.status).toBe("archived")
  expect(exercises.transitions).toEqual([[40, "archived", NOW]])
  expect(auditLog.entries).toEqual([
    { action: "content.archived", actorId: 7, at: NOW, subjectType: "Exercise", subjectId: 40, metadata: { public_id: EXERCISE } },
  ])
})

test.each(["draft", "archived"] as const)("un exercice %s ne s'archive pas", async (status) => {
  const { exercises, useCase } = setup(status)
  expect(refusal(await useCase.call({ actor: team, publicId: EXERCISE }))).toEqual(["conflict", { base: ["transition_not_allowed"] }])
  expect(exercises.transitions).toEqual([])
})

test("hors équipe, refus ; un exercice inconnu est introuvable", async () => {
  const { exercises, useCase } = setup()
  expect(codeOf(await useCase.call({ actor: null, publicId: EXERCISE }))).toBe("forbidden")
  expect(codeOf(await useCase.call({ actor: team, publicId: "inconnu" }))).toBe("not_found")
  expect(exercises.transitions).toEqual([])
})

test.each(["student", "teacher", "school_admin"] as const)("un compte %s n'archive rien et ne laisse aucune trace", async (role) => {
  const { exercises, auditLog, useCase } = setup()
  expect(codeOf(await useCase.call({ actor: actor(role), publicId: EXERCISE }))).toBe("forbidden")
  expect(exercises.transitions).toEqual([])
  expect(auditLog.entries).toEqual([])
})
