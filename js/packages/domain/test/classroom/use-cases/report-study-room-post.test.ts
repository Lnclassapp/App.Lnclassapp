import { beforeEach, expect, it } from "vitest"
import { ReportStudyRoomPost } from "../../../src/classroom/use-cases/report-study-room-post.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { actor, codeOf, FakeEventLog, refused, unwrap } from "../fakes.ts"

const NOW = new Date("2026-12-09T09:00:00Z")

let rows: Set<string>
let eventLog: FakeEventLog
beforeEach(() => {
  rows = new Set()
  eventLog = new FakeEventLog()
})
const report = (
  kind: string,
  { hidden = false, allowed = true, classroomId = null }: { hidden?: boolean; allowed?: boolean; classroomId?: number | null } = {},
) =>
  new ReportStudyRoomPost({
    policy: () => allowed,
    reports: {
      async report({ postId, reporterId }) {
        if (hidden) return failure("not_found")
        rows.add(`${postId}:${reporterId}`)
        return success()
      },
    },
    eventLog,
    clock: fixedClock(NOW),
  }).call({ postId: 1, reporterId: 7, actor: actor({ userId: 7, role: "student", schoolId: 3 }), kind, classroomId })

it("un signalement est enregistré ; deux du même auteur n'en laissent qu'un", async () => {
  unwrap(await report("private"))
  unwrap(await report("private"))
  expect([...rows]).toEqual(["1:7"])
})

it("un message masqué est introuvable, un signalant refusé est interdit : aucun événement", async () => {
  expect(codeOf(await report("classroom", { hidden: true }))).toBe("not_found")
  expect(codeOf(await report("classroom", { allowed: false }))).toBe("forbidden")
  expect(rows.size).toBe(0)
  expect(eventLog.events).toEqual([])
})

it("study_room_reported est écrit une fois par message et signalant, avec le seul genre de la salle", async () => {
  unwrap(await report("classroom", { classroomId: 5 }))
  unwrap(await report("classroom", { classroomId: 5 }))
  const [event, ...others] = eventLog.named("study_room_reported")
  expect(others).toEqual([])
  expect(event).toMatchObject({ userId: 7, role: "student", schoolId: 3, classroomId: 5, dedupKey: "srrep:1:7", occurredAt: NOW })
  expect(event?.properties).toEqual({ kind: "classroom" })
})

it("un genre de salle libre est refusé sans rien écrire", async () => {
  expect(await report("Jean 0700000000")).toEqual(refused("invalid", { kind: ["inclusion"] }))
  expect(rows.size).toBe(0)
  expect(eventLog.events).toEqual([])
})
