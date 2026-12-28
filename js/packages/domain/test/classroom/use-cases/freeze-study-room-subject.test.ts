import { beforeEach, expect, it } from "vitest"
import { StudyRoomWindow } from "../../../src/classroom/entities/study-room-window.ts"
import type { StudyRoomSubjectRepositoryPort } from "../../../src/classroom/ports/study-room-subject-repository-port.ts"
import { FreezeStudyRoomSubject } from "../../../src/classroom/use-cases/freeze-study-room-subject.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { codeOf, unwrap } from "../fakes.ts"

const STARTS = new Date("2026-12-08T10:00:00Z")
const after = (seconds: number) => new Date(STARTS.getTime() + seconds * 1000)
const WINDOW = new StudyRoomWindow({ startsAt: STARTS, endsAt: after(600) })

let freezes: Date[]
let known: boolean
beforeEach(() => {
  freezes = []
  known = true
})
const subjects: StudyRoomSubjectRepositoryPort = {
  locked: async (_, block) => block(known ? { window: WINDOW, frozen: freezes.length > 0 } : null),
  async freeze({ at }) {
    freezes.push(at)
  },
}
const freeze = (at: Date, access = "student") =>
  new FreezeStudyRoomSubject<string>({ policy: (given) => given === "student", subjects, clock: fixedClock(at) }).call({
    sessionId: 1,
    access,
  })

it("ne fige rien avant le début", async () => {
  expect(codeOf(await freeze(after(-1)))).toBe("unavailable")
  expect(freezes).toEqual([])
})

it("fige une fois au début ; les appels suivants retrouvent la version figée", async () => {
  expect(unwrap(await freeze(STARTS))).toEqual({ frozenNow: true })
  expect(unwrap(await freeze(after(5)))).toEqual({ frozenNow: false })
  expect(freezes).toEqual([STARTS])
})

it("refuse qui n'est pas élève, un non-participant et un élève hors de la salle ; rien n'est figé", async () => {
  for (const access of ["teacher", "guest", "student_outside_room"]) expect(codeOf(await freeze(after(1), access))).toBe("forbidden")
  expect(freezes).toEqual([])
})

it("une séance inconnue est introuvable", async () => {
  known = false
  expect(codeOf(await freeze(STARTS))).toBe("not_found")
})
