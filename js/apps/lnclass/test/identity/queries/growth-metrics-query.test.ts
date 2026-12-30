import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { GrowthMetricsQuery, GrowthMetricsQueryRow } from "#server/infrastructure/identity/queries/growth-metrics-query.ts"
import { ago, classroom, countQueries, DAY, joinClassroom, school, student, teacher, withDatabase } from "./support.ts"

withDatabase()
const NOW = new Date("2026-09-28T12:00:00.000Z")
const daysAgo = (days: number) => ago(NOW, days * DAY)
const metrics = () => new GrowthMetricsQuery().call({ from: daysAgo(30), to: NOW })
type Id = { id: number }

const refer = async (referrer: Id, referee: Id, days: number, source = "link") =>
  create("referrals", { referrer_id: referrer.id, referee_id: referee.id, source, created_at: daysAgo(days) })
const share = (user: Id, days: number) => create("referral_shares", { user_id: user.id, channel: "whatsapp", created_at: daysAgo(days) })
const request = (who: Id, status = "pending", given: { school_id?: number; created_at?: Date } = {}) =>
  create("school_join_requests", {
    teacher_id: who.id,
    status,
    ...(status === "pending" ? {} : { decided_at: NOW, decided_via: "team" }),
    ...given,
  })

async function seed() {
  const lycee = await school("Lycée Classique d'Abidjan", { drena_id: (await create("drenas", { name: "Abidjan 1" })).id })
  const old = await teacher({ school: lycee, first_name: "Ancien", created_at: daysAgo(60) })
  const aya = await teacher({ school: lycee, first_name: "Aya", last_name: "Koné", created_at: daysAgo(20) })
  const koffi = await teacher({ school: lycee, first_name: "Koffi", created_at: daysAgo(17) })
  const awa = await teacher({ school: lycee, first_name: "Awa", created_at: daysAgo(10) })
  await refer(aya, koffi, 17)
  await refer(aya, awa, 10)
  await refer(old, aya, 20)
  for (let index = 0; index < 4; index++) await share(aya, 18)
  await share(old, 19)
  await share(old, 40)
  const room = await classroom({ school: lycee })
  const pupils = [await student(), await student(), await student()]
  for (const pupil of pupils) await joinClassroom(pupil, room, { joined_at: daysAgo(5) })
  await request(await teacher({ school: null, created_at: daysAgo(90) }), "pending", { school_id: lycee.id, created_at: daysAgo(3) })
  return { lycee, aya, awa, pupils }
}

describe("GrowthMetricsQuery", () => {
  it(
    "partages, inscriptions, conversion par partage, k de la cohorte et cycle viral",
    inRollback(async () => {
      await seed()
      const row = await metrics()

      expect([row.shares, row.teacherSignups, row.referredSignups, row.linkSignups]).toEqual([5, 3, 3, 3])
      expect(row.conversionRate).toBeCloseTo(0.6)
      expect({ ...row.viral }).toEqual({ cohortSize: 3, shares: 4, referees: 2 })
      expect(row.viral.k).toBeCloseTo(2 / 3)
      expect((row.viral.invitationsPerUser ?? 0) * (row.viral.conversionRate ?? 0)).toBeCloseTo(2 / 3)
      expect(row.viralCycleDays).toBeCloseTo(10) // 40, 3 et 10 jours
    }),
  )

  it(
    "meilleurs parrains, élèves par enseignant actif, classement des établissements, demandes en attente",
    inRollback(async () => {
      const { lycee } = await seed()
      const row = await metrics()

      expect(row.topReferrers).toEqual([
        { name: "Aya Koné", schoolName: "Lycée Classique d'Abidjan", referralsCount: 2 },
        { name: "Ancien Koné", schoolName: "Lycée Classique d'Abidjan", referralsCount: 1 },
      ])
      expect([row.studentsJoined, row.activeTeachers, row.studentsPerTeacher]).toEqual([3, 4, 0.75])
      expect(row.schoolsLeaderboard).toEqual([
        { publicId: lycee.public_id, name: "Lycée Classique d'Abidjan", drenaName: "Abidjan 1", teachersCount: 4 },
      ])
      expect(row.pendingCount).toBe(1)
      expect(row.oldestPending).toEqual([
        { schoolPublicId: lycee.public_id, schoolName: "Lycée Classique d'Abidjan", createdAt: daysAgo(3) },
      ])
    }),
  )

  it(
    "m7 : en attente ou refusé, ni inscription ni cohorte ; un parrainage de garant ne convertit pas un partage",
    inRollback(async () => {
      const { lycee, aya } = await seed()
      await request(await teacher({ school: null, created_at: daysAgo(5) }))
      await request(await teacher({ school: null, created_at: daysAgo(4) }), "rejected")
      const approved = await teacher({ school: lycee, created_at: daysAgo(3) })
      await request(approved, "approved", { school_id: lycee.id })
      await refer(aya, approved, 3, "sponsor")

      const row = await metrics()

      expect([row.teacherSignups, row.viral.cohortSize, row.referredSignups, row.viral.referees]).toEqual([4, 4, 4, 2])
      expect(row.conversionRate).toBeCloseTo(0.6)
    }),
  )

  it(
    "une demande en attente ou refusée, puis un rattachement par ailleurs : une inscription, et plus rien en attente",
    inRollback(async () => {
      const { lycee } = await seed()
      const signups = (await metrics()).teacherSignups
      await request(await teacher({ school: lycee, created_at: daysAgo(5) }), "pending", { created_at: daysAgo(4) })
      await request(await teacher({ school: lycee, created_at: daysAgo(5) }), "rejected")

      const row = await metrics()

      expect([row.teacherSignups, row.viral.cohortSize]).toEqual([signups + 2, signups + 2])
      expect([row.pendingCount, row.oldestPending.map(({ createdAt }) => createdAt)]).toEqual([1, [daysAgo(3)]])
    }),
  )

  it(
    "m7 : un établissement inactif n'est pas classé",
    inRollback(async () => {
      const { lycee } = await seed()
      const closed = await school("Fermé", { status: "inactive" })
      for (let index = 0; index < 5; index++) await teacher({ school: closed })
      expect((await metrics()).schoolsLeaderboard.map(({ publicId }) => publicId)).toEqual([lycee.public_id])
    }),
  )

  it(
    "un élève supprimé sur demande ne compte plus parmi les arrivés (ADR-0036)",
    inRollback(async () => {
      const { pupils } = await seed()
      await db()
        .updateTable("users")
        .set({ anonymized_at: daysAgo(1) })
        .where("id", "=", pupils[0]?.id ?? 0)
        .execute()
      expect((await metrics()).studentsJoined).toBe(2)
    }),
  )

  it(
    "une période vide : des zéros, aucune division par zéro",
    inRollback(async () => {
      await seed()
      const row = await new GrowthMetricsQuery().call({ from: daysAgo(-1), to: daysAgo(-2) })

      expect([row.shares, row.teacherSignups, row.referredSignups, row.studentsJoined]).toEqual([0, 0, 0, 0])
      expect([row.conversionRate, row.viral.k, row.viralCycleDays]).toEqual([null, null, null])
      expect(row.topReferrers).toEqual([])
      const nobody = new GrowthMetricsQueryRow({
        ...row,
        activeTeachers: 0,
        topReferrers: [],
        schoolsLeaderboard: [],
        oldestPending: [],
      })
      expect(nobody.studentsPerTeacher).toBeNull()
    }),
  )

  it(
    "quatre requêtes, quel que soit le volume",
    inRollback(async () => {
      const { awa } = await seed()
      expect(await countQueries(metrics)).toBe(4)
      for (let index = 0; index < 5; index++) await refer(await teacher(), await teacher(), 1)
      for (let index = 0; index < 5; index++) await share(awa, 1)
      expect(await countQueries(metrics)).toBe(4)
    }),
  )
})
