import { describe, expect, test } from "vitest"
import { type ReadEssential, RecordEssentialRead } from "../../../src/assessment/use-cases/record-essential-read.ts"
import { ReadPublishedPolicy } from "../../../src/catalog/policies/read-published-policy.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, FakeEventLog, okValue, only, secondsAfter, student } from "../fakes.ts"

// ADR-0090 §4.1 : seul l'élève laisse une lecture, sur une fiche qu'il a le droit de lire (la règle est rejouée, ADR-0028) ; une
// panne du stockage est signalée et ne lève jamais.
class Unavailable extends Error {}
const NOW = new Date("2026-10-15T09:30:00Z")
const published: ReadEssential = { id: 42, isReadableChainPublished: true, courseId: 8 }
const draft: ReadEssential = { id: 42, isReadableChainPublished: false }

function setup({ failure = null, recorded = true }: { failure?: Error | null; recorded?: boolean } = {}) {
  const records: unknown[] = []
  const reports: unknown[] = []
  const log = new FakeEventLog()
  const reads = {
    record: async (input: unknown) => {
      if (failure) throw failure
      records.push(input)
      return recorded
    },
  }
  const reporter = { report: (error: unknown, options: unknown) => void reports.push([error, options]) }
  const read = (someone: Actor | null = student, essential = published, now = NOW, eventLog: FakeEventLog | null = log) =>
    new RecordEssentialRead({
      reads,
      reporter,
      eventLog,
      policy: new ReadPublishedPolicy(),
      isRecoverable: (error) => error instanceof Unavailable,
      clock: fixedClock(now),
    }).call({ actor: someone, essential })
  return { records, reports, log, read }
}
const teacher = actor("teacher", { userId: 2 })
const direction = actor("school_admin", { userId: 3, schoolId: 9 })
const team = actor("team", { userId: 4 })

describe("la lecture", () => {
  test("CA-12 : l'ouverture par un élève est retenue, pour cette fiche, à l'heure de l'horloge", async () => {
    const { records, read } = setup()
    expect(okValue(await read())).toBe(true)
    expect(records).toEqual([{ studentId: 7, essentialId: 42, at: NOW }])
  })

  test("CA-11 : enseignant, direction et équipe ne laissent jamais de lecture", async () => {
    const { records, read } = setup()
    for (const someone of [teacher, direction, team]) expect(okValue(await read(someone)), someone.role).toBe(false)
    expect(records).toEqual([])
  })

  test("une fiche non publiée : introuvable pour l'élève, l'enseignant et la direction ; sans acteur, refus ; rien n'est retenu", async () => {
    const { records, read } = setup()
    for (const someone of [student, teacher, direction]) expect(codeOf(await read(someone, draft)), someone.role).toBe("not_found")
    expect(codeOf(await read(null))).toBe("forbidden")
    expect(records).toEqual([])
  })

  test("l'équipe lit une fiche non publiée, sans laisser de lecture", async () => {
    const { records, read } = setup()
    expect(okValue(await read(team, draft))).toBe(false)
    expect(records).toEqual([])
  })

  test("une panne du stockage est signalée avec la fiche et l'élève, et la lecture n'est pas retenue", async () => {
    const failure = new Unavailable("base indisponible")
    const { reports, read } = setup({ failure })
    expect(okValue(await read())).toBe(false)
    expect(reports).toEqual([[failure, { handled: true, context: { essential_id: 42, student_id: 7 } }]])
  })

  test("toute autre erreur est un bogue : elle remonte, sans être signalée", async () => {
    const { reports, read } = setup({ failure: new TypeError("bogue") })
    await expect(read()).rejects.toThrow("bogue")
    expect(reports).toEqual([])
  })
})

// Chantier dashboard-aarrr, Lot A : lire une notion écrit lesson_read (première lecture) et active_day ; seul l'élève.
describe("les événements", () => {
  const pupil = actor("student", { schoolId: 3 })
  const counts = (log: FakeEventLog) => [log.named("lesson_read").length, log.named("active_day").length]

  test("lire une notion écrit lesson_read et un active_day", async () => {
    const { log, read } = setup()
    await read(pupil)
    expect(only(log.named("lesson_read"))).toMatchObject({ userId: 7, role: "student", schoolId: 3, dedupKey: "read:7:42" })
    expect(only(log.named("lesson_read")).properties).toEqual({ course_id: 8 })
    expect(only(log.named("active_day")).dedupKey).toBe("active:7:2026-10-15")
  })

  test("quatre lectures le même jour n'écrivent qu'un lesson_read et un active_day", async () => {
    const { log, read } = setup()
    for (let turn = 0; turn < 4; turn += 1) await read(pupil)
    expect(counts(log)).toEqual([1, 1])
  })

  test("le lendemain, une relecture écrit un second active_day mais pas un second lesson_read", async () => {
    const { log, read } = setup()
    await read(pupil)
    await read(pupil, published, secondsAfter(NOW, 86_400))
    expect(counts(log)).toEqual([1, 2])
  })

  test("une lecture que le stockage ne retient pas n'écrit aucun événement", async () => {
    const { log, read } = setup({ recorded: false })
    await read(pupil)
    expect(log.events).toEqual([])
  })

  test("une notion sans cours connu écrit lesson_read sans course_id", async () => {
    const { log, read } = setup()
    await read(pupil, { id: 42, isReadableChainPublished: true })
    expect(only(log.named("lesson_read")).properties).toEqual({})
  })

  test("un enseignant ne laisse aucun événement de lecture", async () => {
    const { log, read } = setup()
    await read(teacher)
    expect(log.events).toEqual([])
  })

  test("une panne du stockage n'écrit aucun événement et la fiche s'affiche", async () => {
    const { log, read } = setup({ failure: new Unavailable() })
    expect((await read(pupil)).ok).toBe(true)
    expect(log.events).toEqual([])
  })

  test("une panne du journal ne casse pas la lecture ; sans journal, elle réussit comme avant", async () => {
    const { log, read } = setup()
    log.failNext = true
    expect(okValue(await read(pupil))).toBe(true)
    expect(okValue(await read(pupil, published, NOW, null))).toBe(true)
  })
})
