import { beforeEach, expect, it } from "vitest"
import { StudyRoomWindow } from "../../../src/classroom/entities/study-room-window.ts"
import type {
  StudyRoomClosingRepositoryPort,
  StudyRoomCompletion,
} from "../../../src/classroom/ports/study-room-closing-repository-port.ts"
import { CloseStudyRoomSession } from "../../../src/classroom/use-cases/close-study-room-session.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { codeOf, FakeEventLog, unwrap } from "../fakes.ts"

const ENDS = new Date("2026-12-08T10:30:00Z")
const WINDOW = new StudyRoomWindow({ startsAt: new Date("2026-12-08T10:00:00Z"), endsAt: ENDS })
const after = (seconds: number) => new Date(ENDS.getTime() + seconds * 1000)
const completion = (studentId: number, fields: Partial<StudyRoomCompletion> = {}): StudyRoomCompletion => ({
  studentId,
  schoolId: 3,
  classroomId: 5,
  kind: "classroom",
  size: 12,
  ...fields,
})

let closings: Date[]
let eventLog: FakeEventLog
beforeEach(() => {
  closings = []
  eventLog = new FakeEventLog()
})

/** Une séance ouverte ; elle garde sa clôture d'un appel à l'autre. */
function sessions(completions: readonly StudyRoomCompletion[] = [], known = true): StudyRoomClosingRepositoryPort {
  let closed = false
  return {
    locked: async (_, block) => block(known ? { window: WINDOW, closed } : null),
    async close({ at }) {
      closings.push(at)
      closed = true
      return completions
    },
  }
}
const close = (port: StudyRoomClosingRepositoryPort, at: Date) =>
  new CloseStudyRoomSession({ sessions: port, eventLog, clock: fixedClock(at) }).call({ sessionId: 44 })

it("ne clôt pas avant l'échéance", async () => {
  expect(codeOf(await close(sessions(), after(-1)))).toBe("unavailable")
  expect(closings).toEqual([])
})

it("clôt à l'échéance ; une tâche en retard clôt encore, à l'heure de l'échéance", async () => {
  unwrap(await close(sessions(), ENDS))
  unwrap(await close(sessions(), after(7200)))
  expect(closings).toEqual([ENDS, ENDS])
})

it("une seconde clôture ne fait rien", async () => {
  const port = sessions()
  expect(unwrap(await close(port, ENDS))).toEqual({ closedNow: true })
  expect(unwrap(await close(port, after(60)))).toEqual({ closedNow: false })
  expect(closings).toHaveLength(1)
})

it("une séance inconnue est introuvable", async () => {
  expect(codeOf(await close(sessions([], false), ENDS))).toBe("not_found")
  expect(eventLog.events).toEqual([])
})

it("la clôture écrit study_room_session_completed pour chaque élève qui a rendu une copie, à l'échéance, une seule fois", async () => {
  const port = sessions([completion(7), completion(8)])
  await close(port, after(3600))
  await close(port, after(7200))
  const line = (userId: number) => ({
    userId,
    role: "student",
    schoolId: 3,
    classroomId: 5,
    dedupKey: `src:44:${userId}`,
    properties: { kind: "classroom", size: 12 },
    occurredAt: ENDS,
  })
  expect(eventLog.named("study_room_session_completed")).toMatchObject([line(7), line(8)])
})

it("une séance sans copie rendue n'écrit rien, ni avant l'échéance", async () => {
  await close(sessions([completion(7, { classroomId: null, kind: "private", size: 2 })]), after(-1))
  await close(sessions(), ENDS)
  expect(eventLog.events).toEqual([])
})
