import { beforeEach, expect, test } from "vitest"
import { Door } from "../../../src/analytics/entities/door.ts"
import { RecordBehaviorPolicy } from "../../../src/analytics/policies/record-behavior-policy.ts"
import { RecordBehavior } from "../../../src/analytics/use-cases/record-behavior.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import type { Result } from "../../../src/shared/result.ts"
import { FakeEventLog, student, teacher } from "../fakes.ts"

const FREE_TEXT = "Jean 0700000000"
const clock = fixedClock(new Date("2026-12-09T09:00:00Z"))
let eventLog: FakeEventLog
let behavior: RecordBehavior
beforeEach(() => {
  eventLog = new FakeEventLog()
  behavior = new RecordBehavior({ eventLog, policy: new RecordBehaviorPolicy(), clock })
})

const twice = async (write: () => Promise<Result<true>>) => {
  for (const result of [await write(), await write()]) expect(result).toEqual({ ok: true, value: true })
}
const written = () =>
  eventLog.events.map((event) => [
    event.name,
    event.userId,
    event.role,
    event.schoolId,
    event.classroomId,
    event.dedupKey,
    event.properties,
  ])

type Case = [title: string, write: () => Promise<Result<true>>, expected: Record<string, unknown>]
const invalid = (field: string) => ({ code: "invalid", errors: { [field]: ["inclusion"] } })
const forbidden = { code: "forbidden" }
const copy = { sessionPublicId: "S", exerciseId: 42, medal: null }
const room = { roomId: 11, kind: "private", size: 3 }

test("correction_opened s'écrit une fois par copie, avec l'exercice et la médaille", async () => {
  await twice(() =>
    behavior.correctionOpened({ actor: student, sessionPublicId: "Ses0000000001", exerciseId: 42, medal: "silver", classroomId: 5 }),
  )
  expect(written()).toEqual([["correction_opened", 7, "student", 3, 5, "corr:Ses0000000001", { exercise_id: 42, medal: "silver" }]])
})

test("correction_opened accepte une copie sans médaille", async () => {
  await twice(() => behavior.correctionOpened({ ...copy, actor: student }))
  expect(eventLog.sole("correction_opened").properties).toEqual({ exercise_id: 42, medal: null })
})

test("help_requested : tout rôle, chaque demande compte", async () => {
  await twice(() => behavior.helpRequested({ actor: student, screen: "student_home" }))
  await behavior.helpRequested({ actor: teacher, screen: "teacher_home" })
  const asked = ["help_requested", 7, "student", 3, null, null, { screen: "student_home" }]
  expect(written()).toEqual([asked, asked, ["help_requested", 8, "teacher", 3, null, null, { screen: "teacher_home" }]])
})

test("feature_interest s'écrit une fois par compte et par porte", async () => {
  for (const feature of Door.ALL) await twice(() => behavior.featureInterest({ actor: student, feature }))
  expect(eventLog.named("feature_interest")).toHaveLength(Door.ALL.length)
  expect(written()[0]).toEqual(["feature_interest", 7, "student", 3, null, "interest:7:subscribe", { feature: "subscribe" }])
})

test("empty_state_seen s'écrit une fois par compte, écran et jour", async () => {
  await twice(() => behavior.emptyStateSeen({ actor: student, screen: "student_classroom" }))
  expect(written()).toEqual([
    ["empty_state_seen", 7, "student", 3, null, "empty:7:student_classroom:2026-12-09", { screen: "student_classroom" }],
  ])
})

test("offline_copy_downloaded s'écrit une fois par exercice et par jour", async () => {
  await twice(() => behavior.offlineCopyDownloaded({ actor: student, exerciseId: 42 }))
  expect(written()).toEqual([["offline_copy_downloaded", 7, "student", 3, null, "offdl:7:42:2026-12-09", { exercise_id: 42 }]])
})

test("study_room_joined s'écrit une fois par salle et par membre", async () => {
  await twice(() => behavior.studyRoomJoined({ ...room, actor: student }))
  expect(written()).toEqual([["study_room_joined", 7, "student", 3, null, "srjoin:private:11:7", { kind: "private", size: 3 }]])
})

test.each<Case>([
  ["corrigé, médaille libre", () => behavior.correctionOpened({ ...copy, actor: student, medal: FREE_TEXT }), invalid("medal")],
  ["corrigé, exercice libre", () => behavior.correctionOpened({ ...copy, actor: student, exerciseId: FREE_TEXT }), invalid("exercise_id")],
  ["corrigé, enseignant", () => behavior.correctionOpened({ ...copy, actor: teacher }), forbidden],
  ["corrigé, visiteur", () => behavior.correctionOpened({ ...copy, actor: null }), forbidden],
  ["aide, écran libre", () => behavior.helpRequested({ actor: student, screen: FREE_TEXT }), invalid("screen")],
  ["aide, sans écran", () => behavior.helpRequested({ actor: student, screen: null }), invalid("screen")],
  ["aide, visiteur", () => behavior.helpRequested({ actor: null, screen: "other" }), forbidden],
  ["porte libre", () => behavior.featureInterest({ actor: student, feature: FREE_TEXT }), invalid("feature")],
  ["porte, visiteur", () => behavior.featureInterest({ actor: null, feature: "littera" }), forbidden],
  ["écran vide libre", () => behavior.emptyStateSeen({ actor: student, screen: FREE_TEXT }), invalid("screen")],
  ["écran vide, visiteur", () => behavior.emptyStateSeen({ actor: null, screen: "student_classroom" }), forbidden],
  ["hors ligne, exercice libre", () => behavior.offlineCopyDownloaded({ actor: student, exerciseId: FREE_TEXT }), invalid("exercise_id")],
  ["hors ligne, enseignant", () => behavior.offlineCopyDownloaded({ actor: teacher, exerciseId: 42 }), forbidden],
  ["hors ligne, visiteur", () => behavior.offlineCopyDownloaded({ actor: null, exerciseId: 42 }), forbidden],
  ["salle, genre libre", () => behavior.studyRoomJoined({ ...room, actor: student, kind: FREE_TEXT }), invalid("kind")],
  ["salle, taille libre", () => behavior.studyRoomJoined({ ...room, actor: student, size: FREE_TEXT }), invalid("size")],
  ["salle vide", () => behavior.studyRoomJoined({ ...room, actor: student, size: 0 }), invalid("size")],
  ["salle, enseignant", () => behavior.studyRoomJoined({ ...room, actor: teacher }), forbidden],
  ["salle, visiteur", () => behavior.studyRoomJoined({ ...room, actor: null }), forbidden],
])("refus sans écriture : %s", async (_title, write, expected) => {
  expect(await write()).toMatchObject({ ok: false, ...expected })
  expect(eventLog.events).toEqual([])
})

test("un échec du journal ne fait pas échouer le geste", async () => {
  eventLog.failNext()
  expect((await behavior.helpRequested({ actor: student, screen: "other" })).ok).toBe(true)
})
