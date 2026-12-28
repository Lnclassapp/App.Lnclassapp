import { describe, expect, test } from "vitest"
import { DailyRotation } from "../../../src/assessment/entities/daily-rotation.ts"
import { ExerciseSession } from "../../../src/assessment/entities/exercise-session.ts"
import { OfflineCopyWindow } from "../../../src/assessment/entities/offline-copy-window.ts"
import { RestartPause } from "../../../src/assessment/entities/restart-pause.ts"
import { addDays } from "../../../src/shared/calendar-date.ts"
import { sessionOf } from "./helpers.ts"

test("session : complète quand toutes les questions sont répondues ; statut et type", () => {
  expect(sessionOf()).toMatchObject({ isComplete: false, isStarted: true, isCompleted: false, isRemediation: false })
  expect(sessionOf({ answeredCount: 4 }).isComplete).toBe(true)
  expect(sessionOf({ status: "completed" })).toMatchObject({ isCompleted: true, isStarted: false })
  expect(sessionOf({ kind: "remediation" }).isRemediation).toBe(true)
  expect(ExerciseSession.STATUSES).toEqual(["started", "completed", "abandoned"])
  expect(ExerciseSession.KINDS).toEqual(["standard", "remediation"])
})

// ADR-0115 §4 : 3 copies vérifiées d'affilée, puis 30 minutes sans « Recommencer » après la fin de la 3e.
describe("pause entre deux recommencements", () => {
  const at = (clock: string): Date => new Date(`2026-10-28T${clock}:00Z`)

  test.each<[string, string[], string, string | null]>([
    ["CA-29", ["10:00", "10:10", "10:20"], "10:49", "10:50"],
    ["dès la fin de la 3e", ["10:00", "10:10", "10:20"], "10:20", "10:50"],
    ["CA-30, la pause est finie", ["10:00", "10:10", "10:20"], "10:50", null],
    ["bien après", ["10:00", "10:10", "10:20"], "12:00", null],
    ["CA-31, pas d'affilée", ["10:00", "10:40", "10:50"], "10:55", null],
    ["30 minutes pile ne sont plus « moins de 30 minutes »", ["10:00", "10:30", "10:40"], "10:41", null],
    ["29 minutes le sont", ["10:01", "10:30", "10:40"], "10:41", "11:10"],
    ["la fin de la 3e compte", ["10:01", "10:30", "10:39"], "10:41", "11:09"],
    ["aucune copie", [], "10:00", null],
    ["une copie", ["10:00"], "10:01", null],
    ["deux copies", ["10:00", "10:10"], "10:11", null],
    ["les 3 dernières, dans n'importe quel ordre", ["11:10", "08:00", "11:00", "11:09", "08:30"], "11:15", "11:40"],
    ["une série ancienne ne compte pas", ["08:00", "08:10", "08:20", "09:30", "09:40", "10:20"], "10:25", null],
  ])("%s", (_name, ends, now, resume) => {
    expect(RestartPause.resumeAt({ completions: ends.map(at), now: at(now) })).toEqual(resume === null ? null : at(resume))
  })

  test("les constantes de la règle", () => {
    expect([RestartPause.STREAK, RestartPause.WINDOW]).toEqual([3, 1800])
  })
})

// ADR-0089 §4.1 : la matière du jour tourne d'un cran par jour et saute celles sans candidat.
describe("matière du jour", () => {
  const SUBJECTS = ["maths", "francais", "svt"]
  const on = (offset: number, withCandidates: Iterable<string> = SUBJECTS, subjects = SUBJECTS): string | null =>
    DailyRotation.subjectFor({ day: addDays(DailyRotation.EPOCH, offset), subjects, withCandidates })

  test("un cran par jour depuis le 1er janvier 2026, en boucle, même avant", () => {
    expect(DailyRotation.EPOCH).toBe("2026-01-01")
    expect([-1, 0, 1, 2, 3, 4].map((offset) => on(offset))).toEqual(["svt", "maths", "francais", "svt", "maths", "francais"])
  })

  test("une matière sans candidat laisse sa place à la suivante, en faisant le tour", () => {
    expect(on(1, ["maths", "svt"])).toBe("svt")
    expect(on(2, new Set(["maths", "francais"]))).toBe("maths")
    expect([0, 1, 2].map((offset) => on(offset, ["maths", "francais"]))).toEqual(["maths", "francais", "maths"])
  })

  test("aucun candidat, ou aucune matière : pas de matière du jour", () => {
    expect([on(0, []), on(0, ["philosophie"]), on(0, ["maths"], [])]).toEqual([null, null, null])
  })
})

// hors-connexion, Lot 0 (ADR §4.5, menace R4)
describe("heure d'une copie hors ligne", () => {
  const received = new Date("2026-11-12T12:00:00Z")
  const ago = (seconds: number): Date => new Date(received.getTime() - seconds * 1000)
  const DAY = 86_400
  const clamp = (time: Date | null, issuedAt = ago(3 * DAY)): Date => OfflineCopyWindow.clamp({ time, issuedAt, receivedAt: received })

  test.each<[string, Date | null, Date | undefined, Date]>([
    ["dans la fenêtre, gardée", ago(3600), undefined, ago(3600)],
    ["future, ramenée à la réception", ago(-3600), undefined, received],
    ["avant l'émission du paquet, ramenée à l'émission", ago(3 * DAY + 60), undefined, ago(3 * DAY)],
    ["paquet de 40 jours : jamais plus de 30 jours", ago(40 * DAY), ago(40 * DAY), ago(30 * DAY)],
    ["31 jours : le plancher", ago(31 * DAY), ago(40 * DAY), ago(OfflineCopyWindow.MAX_AGE)],
    ["paquet émis après la réception : jamais une borne inversée", ago(10), ago(-10), received],
    ["pas d'heure : la réception", null, undefined, received],
  ])("%s", (_name, time, issuedAt, expected) => {
    expect(clamp(time, issuedAt)).toEqual(expected)
  })

  test("le plancher et le plafond", () => {
    expect(OfflineCopyWindow.bounds({ issuedAt: ago(3 * DAY), receivedAt: received })).toEqual([ago(3 * DAY), received])
  })
})
