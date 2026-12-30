import { beforeEach, expect, it } from "vitest"
import { SessionDaysInput } from "../../../src/classroom/dtos/session-days-input.ts"
import { SetSessionDaysPolicy } from "../../../src/classroom/policies/set-session-days-policy.ts"
import { SetSessionDays } from "../../../src/classroom/use-cases/set-session-days.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, classroom, classroomsOf, codeOf, FakeSessionDays, refused, unwrap } from "../fakes.ts"

const NOW = new Date("2026-10-05T10:00:00Z")
const THIRD = classroom({ schoolId: 1, id: 3, publicId: "cls3b", name: "3ème B", teacherIds: [7], levelId: 4 })
const CLASSROOMS = classroomsOf(THIRD, classroom({ schoolId: 1, id: 4, publicId: "clsold", teacherIds: [7], status: "archived" }))
const TEACHER = actor({ userId: 7, role: "teacher", schoolId: 1 })

let sessionDays: FakeSessionDays
beforeEach(() => {
  sessionDays = new FakeSessionDays({ "7:3": [1, 4] })
})
const set = (weekdays: string[], { classroomPublicId = "cls3b", by = TEACHER as Actor | null } = {}) =>
  new SetSessionDays({ classrooms: CLASSROOMS, sessionDays, policy: new SetSessionDaysPolicy(), clock: fixedClock(NOW) }).call({
    actor: by,
    dto: new SessionDaysInput({ classroomPublicId, weekdays }),
  })

it("remplace les jours de l'enseignant et rend la classe avec ses nouveaux jours", async () => {
  const saved = unwrap(await set(["2", "5"]))
  expect(saved.classroom).toBe(THIRD)
  expect(saved.sessionDays.weekdays).toEqual([2, 5])
  expect(sessionDays.writes).toEqual([[7, 3, [2, 5], NOW]])
})

it("B-021 : des jours que la base refuse (enseignement retiré entre-temps) : forbidden, rien n'est enregistré", async () => {
  sessionDays.accepts = false
  expect(await set(["2", "5"])).toEqual(refused("forbidden"))
  expect(sessionDays.writes).toEqual([])
})

it("tout décocher est refusé (B-012), un jour hors de lundi … samedi aussi ; rien n'est écrit", async () => {
  expect(await set([""])).toEqual(refused("invalid", { weekdays: ["blank"] }))
  expect(await set(["1", "7"])).toEqual(refused("invalid", { weekdays: ["inclusion"] }))
  expect(sessionDays.writes).toEqual([])
})

it("refus : l'équipe, un autre enseignant, un élève, un visiteur, une classe archivée ; rien n'est écrit", async () => {
  const others = [
    actor({ userId: 99, role: "team", teamRole: "content" }),
    actor({ userId: 8, role: "teacher", schoolId: 1 }),
    actor({ userId: 7, role: "student" }),
    null,
  ]
  for (const by of others) expect(codeOf(await set(["2"], { by }))).toBe("forbidden")
  expect(await set(["2"], { classroomPublicId: "clsold" })).toEqual(refused("forbidden", { base: ["classroom_archived"] }))
  expect(sessionDays.writes).toEqual([])
})

it("une classe inconnue est introuvable", async () => {
  expect(codeOf(await set(["2"], { classroomPublicId: "inconnue" }))).toBe("not_found")
})
