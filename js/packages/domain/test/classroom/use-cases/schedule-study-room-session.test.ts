import { beforeEach, expect, it } from "vitest"
import {
  ScheduleStudyRoomSession,
  type StudyRoomQuestionRow,
  type StudyRoomSchedule,
} from "../../../src/classroom/use-cases/schedule-study-room-session.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { success } from "../../../src/shared/result.ts"
import { codeOf, unwrap } from "../fakes.ts"

const NOW = new Date("2026-12-08T10:00:00Z")
const after = (seconds: number) => new Date(NOW.getTime() + seconds * 1000)
const question = (fields: Partial<StudyRoomQuestionRow> = {}): StudyRoomQuestionRow => ({
  type: "numeric",
  prompt: "2+2 ?",
  details: "",
  ...fields,
})
const VALID: StudyRoomSchedule<string, string> = {
  access: "access",
  title: "Fractions",
  instructions: "",
  startsAt: after(3600),
  endsAt: after(7200),
  source: null,
  questions: [question()],
}

let scheduled: unknown[]
beforeEach(() => {
  scheduled = []
})
const schedule = (fields: Partial<typeof VALID> = {}, allowed = true) =>
  new ScheduleStudyRoomSession<string, string, null>({
    policy: () => allowed,
    async sessions(input) {
      scheduled.push(input)
      return success()
    },
    clock: fixedClock(NOW),
  }).call({ ...VALID, ...fields })

it("programme une séance valide avec ses questions ; les questions entièrement vides sont ignorées", async () => {
  unwrap(await schedule({ questions: [question(), question({ prompt: "" })] }))
  expect(scheduled).toEqual([VALID])
})

it("refuse sans droit", async () => {
  expect(codeOf(await schedule({}, false))).toBe("forbidden")
  expect(scheduled).toEqual([])
})

it.each<{ cas: string; fields: Partial<typeof VALID> }>([
  { cas: "titre vide", fields: { title: "" } },
  { cas: "titre trop long", fields: { title: "x".repeat(121) } },
  { cas: "consignes trop longues", fields: { instructions: "x".repeat(4_001) } },
  { cas: "sans début", fields: { startsAt: null } },
  { cas: "sans fin", fields: { endsAt: null } },
  { cas: "début passé", fields: { startsAt: after(-60) } },
  { cas: "fin au début", fields: { endsAt: after(3600) } },
  { cas: "leçon et questions", fields: { source: "lesson" } },
  { cas: "aucune question", fields: { questions: [] } },
  { cas: "six questions", fields: { questions: Array(6).fill(question()) } },
  { cas: "type inconnu", fields: { questions: [question({ type: "inconnu" })] } },
  { cas: "énoncé vide", fields: { questions: [question({ prompt: "", details: "x" })] } },
  { cas: "énoncé trop long", fields: { questions: [question({ prompt: "x".repeat(2_001) })] } },
  { cas: "détails trop longs", fields: { questions: [question({ details: "x".repeat(2_001) })] } },
])("refuse en invalid : $cas", async ({ fields }) => {
  expect(codeOf(await schedule(fields))).toBe("invalid")
  expect(scheduled).toEqual([])
})

it("accepte une leçon sans question, et un sujet libre de cinq questions", async () => {
  unwrap(await schedule({ source: "lesson", questions: [] }))
  unwrap(await schedule({ questions: Array(5).fill(question()) }))
  expect(scheduled).toHaveLength(2)
})
