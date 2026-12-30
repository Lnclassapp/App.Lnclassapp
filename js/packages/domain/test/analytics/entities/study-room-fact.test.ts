import { expect, test } from "vitest"
import { StudyRoomFact } from "../../../src/analytics/entities/study-room-fact.ts"

type Input = Parameters<typeof StudyRoomFact.event>[0]
const AT = new Date("2026-12-09T09:00:00Z")
const build = (overrides: Record<string, unknown> = {}) =>
  StudyRoomFact.event({
    ...({ name: "study_room_created", userId: 4, schoolId: 2, kind: "private", size: 1, at: AT, dedupKey: "k" } satisfies Input),
    ...overrides,
  })

test.each(StudyRoomFact.NAMES)("%s se construit avec un genre et une taille", (name) => {
  expect(build({ name, kind: "classroom", size: 12, classroomId: 9 })).toMatchObject({
    name,
    role: "student",
    userId: 4,
    schoolId: 2,
    classroomId: 9,
    properties: { kind: "classroom", size: 12 },
  })
})

test("un signalement sans taille n'écrit que le genre", () => {
  expect(build({ name: "study_room_reported", size: null }).properties).toEqual({ kind: "private" })
})

test.each([{ name: "study_room_deleted" }, { kind: "Jean 0700000000" }, { size: 0 }, { size: "12" }])(
  "une valeur hors liste est refusée : %j",
  (overrides) => {
    expect(() => build(overrides)).toThrow(/inconnu|invalide/)
  },
)
