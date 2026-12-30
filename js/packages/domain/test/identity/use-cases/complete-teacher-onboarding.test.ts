import { expect, test } from "vitest"
import type { TeachingRepositoryPort } from "../../../src/classroom/ports/teaching-repository-port.ts"
import { CompleteOnboardingPolicy } from "../../../src/identity/policies/complete-onboarding-policy.ts"
import type { TeacherProfileRepositoryPort } from "../../../src/identity/ports/teacher-profile-repository-port.ts"
import { CompleteTeacherOnboarding } from "../../../src/identity/use-cases/complete-teacher-onboarding.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, fake, HOUR, later, refusal } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")

function setup(classroomIds: readonly number[] = [11, 13]) {
  // Idempotent comme le vrai dépôt : une date déjà posée n'est jamais déplacée.
  const completed = new Map<number, Date>()
  const profiles = fake<TeacherProfileRepositoryPort>({
    completeOnboarding: async ({ userId, at }) => completed.set(userId, completed.get(userId) ?? at).has(userId),
  })
  const teachings = fake<TeachingRepositoryPort>({ classroomIdsFor: async ({ teacherId }) => (teacherId === 5 ? classroomIds : [11]) })
  const complete = ({ by = actor("teacher", 5, { schoolId: 31 }), at = NOW }: { by?: ReturnType<typeof actor> | null; at?: Date } = {}) =>
    new CompleteTeacherOnboarding({ profiles, teachings, policy: new CompleteOnboardingPolicy(), clock: fixedClock(at) }).call({
      actor: by,
    })
  return { completed, complete }
}

test("avec au moins une classe déclarée, l'onboarding est enregistré à l'heure de l'horloge", async () => {
  const { completed, complete } = setup()
  expect(codeOf(await complete())).toBe("ok")
  expect([...completed]).toEqual([[5, NOW]])
})

test("terminer une seconde fois réussit sans déplacer la date", async () => {
  const { completed, complete } = setup()
  await complete()
  expect(codeOf(await complete({ at: later(NOW, HOUR) }))).toBe("ok")
  expect([...completed]).toEqual([[5, NOW]])
})

test("sans aucune classe déclarée : invalid, rien n'est enregistré", async () => {
  const { completed, complete } = setup([])
  expect(refusal(await complete())).toEqual(["invalid", { base: ["no_classroom"] }])
  expect(completed.size).toBe(0)
})

test.each([
  ["l'équipe", actor("team", 5)],
  ["un visiteur", null],
])("hors du rôle enseignant (%s) : refus, rien n'est enregistré", async (_who, by) => {
  const { completed, complete } = setup()
  expect(codeOf(await complete({ by }))).toBe("forbidden")
  expect(completed.size).toBe(0)
})
