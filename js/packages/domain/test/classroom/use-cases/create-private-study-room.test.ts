import { beforeEach, expect, it } from "vitest"
import { CreatePrivateStudyRoom } from "../../../src/classroom/use-cases/create-private-study-room.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { actor, codeOf, FakeEventLog, unwrap } from "../fakes.ts"

const NOW = new Date("2026-12-09T09:00:00Z")

let created: unknown[]
let eventLog: FakeEventLog
beforeEach(() => {
  created = []
  eventLog = new FakeEventLog()
})
const create = (name: string, { allowed = true, refused = false } = {}) =>
  new CreatePrivateStudyRoom({
    rooms: {
      async create(input) {
        if (refused) return failure("conflict")
        created.push(input)
        return success({ id: 31, publicId: "room31", name: input.name })
      },
    },
    policy: async () => allowed,
    eventLog,
    clock: fixedClock(NOW),
  }).call({ actor: actor({ userId: 5, role: "student", schoolId: 2 }), name })

it("crée la salle de l'élève", async () => {
  unwrap(await create("Maths"))
  expect(created).toEqual([{ ownerId: 5, name: "Maths" }])
})

it("écrit study_room_created : élève, genre private, taille 1, une fois par salle ; le nom n'y est pas", async () => {
  await create("Maths")
  const [event, ...others] = eventLog.named("study_room_created")
  expect(others).toEqual([])
  expect(event).toMatchObject({ userId: 5, role: "student", schoolId: 2, dedupKey: "srcreated:31", occurredAt: NOW })
  expect(event?.properties).toEqual({ kind: "private", size: 1 })
})

it("une salle qui n'a pas pu être créée n'écrit pas study_room_created", async () => {
  expect(codeOf(await create("Maths", { refused: true }))).toBe("conflict")
  expect(eventLog.events).toEqual([])
})

it.each([
  { cas: "acteur non éligible", name: "Maths", allowed: false, code: "forbidden" },
  { cas: "nom vide", name: "", allowed: true, code: "invalid" },
  { cas: "nom trop long", name: "x".repeat(81), allowed: true, code: "invalid" },
])("refuse sans rien créer : $cas", async ({ name, allowed, code }) => {
  expect(codeOf(await create(name, { allowed }))).toBe(code)
  expect(created).toEqual([])
  expect(eventLog.events).toEqual([])
})

it("un nom de 80 caractères est accepté", async () => {
  unwrap(await create("é".repeat(80)))
  expect(created).toHaveLength(1)
})
