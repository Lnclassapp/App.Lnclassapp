import { create, inRollback } from "@lnclass/db/testing"
import { Offer } from "@lnclass/domain/billing/entities/offer"
import { describe, expect, it } from "vitest"
import { Retention, Steps, StudentFunnelQuery } from "#server/infrastructure/identity/queries/student-funnel-query.ts"
import {
  ago,
  classroom,
  countQueries,
  course,
  DAY,
  defined,
  exercise,
  HOUR,
  joinClassroom,
  pupilOf,
  session,
  student,
  withDatabase,
} from "./support.ts"

withDatabase()
const NOW = new Date("2026-11-16T12:00:00.000Z")
const MONDAY = new Date("2026-11-02T09:00:00.000Z")
const FROM = ago(NOW, 30 * DAY)
const later = (days: number, from = MONDAY) => new Date(from.getTime() + days * DAY)
const query = new StudentFunnelQuery()
const report = () => query.call({ from: FROM, to: NOW, now: NOW })
type Id = { id: number }

const passed = async (pupil: Id, at: Date, { score = 100, on }: { score?: number; on?: Id } = {}) =>
  session(pupil, on ?? (await exercise()), at, { score_percent: score, completed_at: at })

async function seed() {
  const room = await classroom()
  // Seul, inscrit lundi 2 : lit une notion, réussit deux exercices distincts (dont un repris), revient à J+8.
  const alone = await pupilOf(room, { created_at: MONDAY })
  const essential = await create("essentials", await course())
  await create("essential_reads", {
    student_id: alone.id,
    essential_id: essential.id,
    first_read_at: new Date(MONDAY.getTime() + HOUR),
    last_read_at: later(8),
  })
  const on = await exercise()
  await passed(alone, later(1), { on })
  await passed(alone, later(2), { on })
  await passed(alone, later(2))
  // Amenée par le lien de sa classe, même semaine : commence un exercice, le rate à 47 %.
  const linked = await pupilOf(room, { joinedVia: "link", created_at: later(1) })
  await passed(linked, later(1), { score: 47 })
  // Amené par l'ancien code, semaine suivante : aucune activité.
  const coded = await pupilOf(room, { joinedVia: "code", created_at: later(7) })
  // Hors période, ou anonymisé : jamais comptés.
  await pupilOf(room, { created_at: ago(NOW, 60 * DAY) })
  await pupilOf(room, { created_at: MONDAY, anonymized_at: ago(NOW, DAY) })
  return { room, alone, linked, coded }
}

describe("StudentFunnelQuery", () => {
  it(
    "l'entonnoir par semaine et par voie d'arrivée",
    inRollback(async () => {
      await seed()
      const rows = await query.weekly({ from: FROM, to: NOW, now: NOW })
      expect(rows.map(({ weekOn, channel, steps }) => [weekOn, channel, Steps.toArray(steps)])).toEqual([
        ["2026-11-02", "link", [1, 0, 1, 0, 0, 0]],
        ["2026-11-02", "standard", [1, 1, 1, 1, 1, 0]],
        ["2026-11-09", "code", [1, 0, 0, 0, 0, 0]],
      ])
    }),
  )

  it(
    "la réussite se lit sur la note sur 20 (ADR-0106) : 48 % réussit, 47 % non",
    inRollback(async () => {
      const { coded } = await seed()
      await passed(coded, ago(NOW, DAY), { score: 48 })
      expect(StudentFunnelQuery.PASS_SCORE).toBe(48)
      expect((await report()).total.passed_one).toBe(2)
    }),
  )

  it(
    "trois réussites du même exercice sont un exercice réussi",
    inRollback(async () => {
      const { coded } = await seed()
      const on = await exercise()
      for (let index = 0; index < 3; index++) await passed(coded, ago(NOW, DAY), { on })
      const { passed_one, passed_two } = (await report()).groups.classroom
      expect([passed_one, passed_two]).toEqual([1, 0])
    }),
  )

  it(
    "la première adhésion donne la voie ; un élève sans adhésion est à part, une fois",
    inRollback(async () => {
      const { alone } = await seed()
      await student({ created_at: MONDAY })
      await joinClassroom(alone, await classroom(), { primary: false, joined_at: NOW, joined_via: "link" })

      const { groups, total } = await report()
      expect([groups.alone.signed_up, groups.classroom.signed_up, groups.none.signed_up, total.signed_up]).toEqual([1, 2, 1, 4])
    }),
  )

  it(
    "le taux de chaque étape sur les inscriptions, null sans inscription",
    inRollback(async () => {
      await seed()
      const { total, groups } = await report()
      expect(Steps.rate(total, "started")).toBeCloseTo(2 / 3)
      expect(Steps.rate(total, "passed_one")).toBeCloseTo(1 / 3)
      expect(Steps.rate(Steps.zero, "passed_one")).toBeNull()
      expect(Steps.toArray(groups.none)).toEqual([0, 0, 0, 0, 0, 0])
    }),
  )

  it(
    "le délai médian de l'inscription à la première réussite, par groupe et au total",
    inRollback(async () => {
      const { room } = await seed()
      await passed(await pupilOf(room, { created_at: MONDAY }), later(10))
      // Reprise de données : une réussite datée d'avant l'inscription compte 0 jour.
      await passed(await pupilOf(room, { joinedVia: "link", created_at: later(3) }), later(2))

      const medians = (await report()).medianActivationDays

      expect(medians.total).toBeCloseTo(1) // 0, 1 et 10 jours
      expect(medians.alone).toBeCloseTo(5.5)
      expect(medians.classroom).toBeCloseTo(0)
      expect(medians.none).toBeUndefined()
    }),
  )

  it(
    "rétention : revenu à J+n ou plus tard, mesurable seulement une fois J+n passé",
    inRollback(async () => {
      await seed()
      const { cohorts } = await report()
      const first = defined(cohorts[0])

      expect(cohorts.map(({ weekOn, partial }) => [weekOn, partial])).toEqual([
        ["2026-11-02", false],
        ["2026-11-09", false],
      ])
      expect(first.signedUp).toBe(2)
      expect(first.retention).toEqual({
        1: { eligible: 2, retained: 1 },
        7: { eligible: 2, retained: 1 },
        30: { eligible: 0, retained: 0 },
      })
      expect([Retention.rate(first.retention[7]), Retention.rate(first.retention[30])]).toEqual([0.5, null])
      const shorter = await query.call({ from: new Date(MONDAY.getTime() + HOUR), to: NOW, now: NOW })
      expect(shorter.cohorts[0]?.partial).toBe(true)
    }),
  )

  it(
    "une réponse compte comme une activité",
    inRollback(async () => {
      const { coded } = await seed()
      const on = await exercise()
      const opened = await session(coded, on, later(7))
      expect((await report()).cohorts.at(-1)?.retention[7]).toEqual({ eligible: 1, retained: 0 })
      await create("question_attempts", {
        exercise_session_id: opened.id,
        question_id: (await create("questions", { exercise_id: on.id })).id,
        answered_at: new Date(later(14).getTime() + HOUR),
      })
      expect((await report()).cohorts.at(-1)?.retention[7]).toEqual({ eligible: 1, retained: 1 })
    }),
  )

  it(
    "revenu : cartes activées dans la période, leur montant, les élèves abonnés aujourd'hui",
    inRollback(async () => {
      const { alone } = await seed()
      const card = (at: string, holder?: Id) =>
        create("billing_activation_cards", {
          state: "activated",
          price_xof: 10_000,
          valid_until: "2027-07-31",
          activated_at: new Date(at),
          student_id: holder?.id ?? null,
        })
      await card("2026-11-12T14:00:00Z", alone)
      await card("2026-11-12T14:00:00Z", await student({ anonymized_at: ago(NOW, DAY) }))
      await card("2026-11-13T09:00:00Z")
      await create("billing_activation_cards", { state: "issued", price_xof: 10_000, valid_until: "2027-07-31" })

      expect((await report()).revenue).toEqual({ activatedCards: 3, amountXof: 30_000, subscribedStudents: 1, betaOpen: true })
      expect((await query.call({ from: ago(NOW, DAY), to: NOW, now: NOW })).revenue).toMatchObject({ activatedCards: 0, amountXof: 0 })
    }),
  )

  it(
    "la bêta ferme le jour de Offer.BETA_ENDS_ON",
    inRollback(async () => {
      const original = Offer.BETA_ENDS_ON
      try {
        Object.assign(Offer, { BETA_ENDS_ON: "2026-11-17" })
        expect((await report()).revenue.betaOpen).toBe(true)
        Object.assign(Offer, { BETA_ENDS_ON: "2026-11-16" })
        expect((await report()).revenue.betaOpen).toBe(false)
      } finally {
        Object.assign(Offer, { BETA_ENDS_ON: original })
      }
    }),
  )

  it(
    "une période vide : zéro partout, ni cohorte ni médiane",
    inRollback(async () => {
      await seed()
      const empty = await query.call({ from: ago(NOW, HOUR), to: NOW, now: NOW })
      expect([empty.total.signed_up, empty.cohorts, empty.medianActivationDays]).toEqual([0, [], {}])
    }),
  )

  it(
    "trois requêtes, quel que soit le nombre d'élèves",
    inRollback(async () => {
      const { room } = await seed()
      expect(await countQueries(report)).toBe(3)
      for (let index = 0; index < 8; index++) await passed(await pupilOf(room, { created_at: MONDAY }), later(1))
      expect(await countQueries(report)).toBe(3)
    }),
  )
})
