import { db, jsonb } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { PurgeStudyRoomResults } from "@lnclass/domain/classroom/use-cases/purge-study-room-results"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, expect, vi } from "vitest"
import { captureLogs } from "#server/http/log.ts"
import purge from "#server/jobs/classroom/purge-study-room-results.job.ts"
import { signInAs, withDatabase } from "../../../support/index.ts"
import { pilotClassroom, sessionEnding, test, travelTo } from "../../api/classroom/study-rooms-support.ts"

withDatabase()
afterEach(() => {
  captureLogs(null)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const at = (text: string): Date => new Date(`${text}:00Z`)
const run = () => purge.perform({})

/** Une séance finie avec sa copie, son sujet, son corrigé et sa note. */
async function resultsOf(ends: Date) {
  const { user } = await signInAs("student")
  const session = await sessionEnding(ends, { classroom_id: (await pilotClassroom()).id, organizer_id: user.id, title: "Séance" })
  const given = { study_room_session_id: session.id }
  await create("study_room_participations", { ...given, student_id: user.id })
  await create("study_room_subjects", { ...given, questions: jsonb([]), corrections: jsonb({}), frozen_at: session.starts_at })
  const copy = { answers: jsonb({}), revision: 1, saved_at: session.starts_at, frozen_at: ends }
  await create("study_room_copies", { ...given, ...copy, student_id: user.id })
  await create("study_room_answer_keys", { ...given, entries: jsonb({ q1: "k" }), published_by_id: user.id, published_at: ends })
  await create("study_room_grades", { ...given, student_id: user.id, mark: 12, graded_by_id: user.id })
  return session
}
const TABLES = ["study_room_copies", "study_room_subjects", "study_room_answer_keys", "study_room_grades"] as const
const countsOf = ({ id }: { id: number }) =>
  Promise.all(
    TABLES.map(async (table) => (await db().selectFrom(table).select("id").where("study_room_session_id", "=", id).execute()).length),
  )

test("chaque nuit : seulement les années révolues, et les séances restent", async () => {
  expect([purge.name, purge.cron]).toEqual(["classroom/purge_study_room_results", "15 4 * * *"])
  const [old, current] = [await resultsOf(at("2026-06-20T10:00")), await resultsOf(at("2026-11-20T10:00"))]
  travelTo(at("2026-12-08T04:00"))
  expect(await run()).toEqual({ grades: 1, answerKeys: 1, copies: 1, subjects: 1 })
  expect([await countsOf(old), await countsOf(current)]).toEqual([
    [0, 0, 0, 0],
    [1, 1, 1, 1],
  ])
  expect(await db().selectFrom("study_room_sessions").select("id").execute()).toHaveLength(2)
})

test("le 1er septembre ferme l'année scolaire", async () => {
  const old = await resultsOf(at("2027-06-20T10:00"))
  travelTo(at("2027-08-31T23:59"))
  await run()
  expect(await countsOf(old)).toEqual([1, 1, 1, 1])
  travelTo(at("2027-09-01T00:01"))
  await run()
  expect(await countsOf(old)).toEqual([0, 0, 0, 0])
})

test("rien à supprimer n'est pas une erreur, et se journalise", async () => {
  const lines: string[] = []
  captureLogs((line) => lines.push(line))
  expect(await run()).toEqual({ grades: 0, answerKeys: 0, copies: 0, subjects: 0 })
  const [line = "{}"] = lines.filter((each) => each.includes("study_room_results_purged"))
  expect(JSON.parse(line)).toMatchObject({ copies: 0, subjects: 0, corrections: 0, grades: 0 })
})

test("une purge en échec lève une erreur", async () => {
  vi.spyOn(PurgeStudyRoomResults.prototype, "call").mockResolvedValue(failure("locked"))
  await expect(run()).rejects.toThrow("Study room results purge failed: locked")
})
