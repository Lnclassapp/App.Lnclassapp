import { create, inRollback } from "@lnclass/db/testing"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { TeamHomeModel } from "#contracts/teams/homes.ts"
import homes from "#server/api/teams/homes.routes.ts"
import { logEvent, logSignup, statementsOf } from "../../../analytics/queries/support.ts"
import { clientFor, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(homes)

const TUESDAY = new Date("2026-12-08T10:00:00Z")
const DAY = 86_400_000
const daysAgo = (days: number) => new Date(Date.now() - days * DAY)
const at = (now: Date | string) => vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) })
afterEach(() => {
  vi.useRealTimers()
})

type TeamRole = "admin" | "content" | "field"
const homeOf = async (team_role: TeamRole = "admin"): Promise<TeamHomeModel> =>
  (await (await signInAs("team", { team_role })).get<TeamHomeModel>("/api/teams")).json

const joinRequest = (given: Parameters<typeof create<"school_join_requests">>[1] = {}) =>
  create("school_join_requests", { status: "pending", created_at: daysAgo(1), ...given })
async function deletionRequest(requested_on: string, status = "pending") {
  const user = await create("users", { first_name: "Ama", last_name: "Diallo" })
  const closed = status === "pending" ? {} : { closed_at: new Date(), closed_by_id: user.id }
  await create("account_deletion_requests", { user_id: user.id, requested_on, recorded_by_id: user.id, status, ...closed })
  return user
}
async function report(created_at: Date) {
  const author = await create("users", { first_name: "Aya", last_name: "Koné" })
  const post = await create("study_room_posts", { author_id: author.id, body: "À instruire" })
  await create("study_room_reports", { study_room_post_id: post.id, created_at })
  return post
}

it(
  "réservé à l'équipe ; sans second facteur vérifié, renvoi au second facteur",
  inRollback(async () => {
    await expectRights("GET /api/teams", teamOnly(200))
    const member = await create("users", { role: "team", team_role: "admin" })
    const reply = await (await clientFor(member, { isVerified: false })).get("/api/teams")
    expect(reply).toMatchObject({ status: 200, json: { redirect: "/identity/second-factor/enrollment/new" } })
  }),
)

describe("« À traiter »", () => {
  it(
    "les trois sortes, du plus ancien au plus récent, chacune avec son compte, son âge et sa référence",
    inRollback(async () => {
      at(TUESDAY)
      const post = await report(daysAgo(2))
      const school = await create("schools", { name: "Lycée de Bouaké" })
      const teacher = await create("users", { role: "teacher", first_name: "Kofi", last_name: "Yao" })
      await joinRequest({ school_id: school.id, teacher_id: teacher.id, created_at: daysAgo(5) })
      const pupil = await deletionRequest("2026-12-08")
      expect((await homeOf()).inbox).toEqual({
        shown: [
          { kind: "pending_teacher", reference: school.public_id, account: "Kofi Yao · Lycée de Bouaké", ageDays: 5, due: null },
          { kind: "study_room_report", reference: post.public_id, account: "Aya Koné", ageDays: 2, due: null },
          {
            kind: "deletion_request",
            reference: pupil.public_id,
            account: "Ama Diallo",
            ageDays: 0,
            due: { dueOn: "2027-01-07", stage: "on_time" },
          },
        ],
        folded: [],
        capped: false,
      })
    }),
  )

  it(
    "l'échéance d'une suppression : bientôt dès le 25e jour, en retard dès le 31e",
    inRollback(async () => {
      await deletionRequest("2026-09-01")
      const stages: Record<number, unknown> = {}
      for (const day of [24, 25, 30, 31]) {
        at(new Date(Date.parse("2026-09-01T10:00:00Z") + day * DAY))
        stages[day] = (await homeOf()).inbox.shown[0]?.due
      }
      const dueOn = "2026-10-01"
      expect(stages).toEqual({
        24: { dueOn, stage: "on_time" },
        25: { dueOn, stage: "soon" },
        30: { dueOn, stage: "soon" },
        31: { dueOn, stage: "late" },
      })
    }),
  )

  it.each([
    [3, 3, 0, false],
    [5, 3, 2, false],
    [20, 3, 17, false],
    [21, 3, 17, true],
  ])("%i demandes : %i lignes, %i repliées, au-delà du plafond : %s", (count, shown, folded, capped) =>
    inRollback(async () => {
      for (let index = 0; index < count; index++) await joinRequest({ created_at: daysAgo(index + 1) })
      const { inbox } = await homeOf()
      expect([inbox.shown.length, inbox.folded.length, inbox.capped]).toEqual([shown, folded, capped])
    })(),
  )

  it(
    "ce qui est déjà traité n'y est pas",
    inRollback(async () => {
      await joinRequest({ status: "approved", decided_at: new Date() })
      await deletionRequest("2026-09-01", "processed")
      expect((await homeOf()).inbox).toEqual({ shown: [], folded: [], capped: false })
    }),
  )

  it(
    "seul l'admin voit les demandes de suppression, que lui seul traite",
    inRollback(async () => {
      await deletionRequest("2026-12-01")
      await joinRequest()
      const kinds: Record<string, string[]> = {}
      for (const role of ["admin", "content", "field"] as const)
        kinds[role] = (await homeOf(role)).inbox.shown.map(({ kind }) => kind).sort()
      expect(kinds).toEqual({ admin: ["deletion_request", "pending_teacher"], content: ["pending_teacher"], field: ["pending_teacher"] })
    }),
  )
})

describe("le pouls et les trois chiffres", () => {
  const learners = async (count: number, on: "2026-12-08" | "2026-12-01", first = 1) => {
    for (let index = 0; index < count; index++) await logEvent("exercise_completed", { at: on, user_id: first + index })
  }

  it.each([
    [26, 25, { learners: 26, change: 4 }],
    [5, 10, { learners: 5, change: -50 }],
    [12, 0, { learners: 12, change: null }],
    [0, 0, { learners: null, change: null }],
  ])("%i élèves cette semaine, %i aux mêmes jours de S-1", (current, previous, expected) =>
    inRollback(async () => {
      at(TUESDAY)
      await learners(current, "2026-12-08")
      await learners(previous, "2026-12-01", 1000)
      expect(await homeOf()).toMatchObject({ today: "2026-12-08", pulse: expected })
    })(),
  )

  it(
    "inscriptions du jour, enseignants actifs de la semaine, établissements à risque",
    inRollback(async () => {
      at(TUESDAY)
      // Aucun enseignant encore compté cette semaine : null (un tiret), pas 0.
      expect((await homeOf()).figures).toEqual({ signups: 0, activeTeachers: null, atRisk: 0 })

      await logSignup(1, { at: new Date("2026-12-08T07:00:00Z"), role: "student" })
      await logSignup(2, { at: new Date("2026-12-08T08:00:00Z"), role: "teacher" })
      await logSignup(3, { at: new Date("2026-12-07T08:00:00Z"), role: "student" })
      const active = (week_start: string, user_id: number, given: { role: string; school_id?: number }) =>
        create("analytics_weekly_actives", { week_start, user_id, ...given })
      for (const user of [50, 51]) await active("2026-12-07", user, { role: "teacher" })
      const lastClosed = new SchoolWeek({ monday: "2026-11-30" })
      const { id: school_id } = await create("schools")
      await logEvent("assignment_created", { at: lastClosed.sunday, user_id: 9, role: "teacher", school_id })
      for (let index = 0; index < 10; index++) await active(lastClosed.shift(-4).monday, 100 + index, { role: "student", school_id })
      for (let index = 0; index < 3; index++) await active(lastClosed.monday, 100 + index, { role: "student", school_id })
      expect((await homeOf()).figures).toEqual({ signups: 2, activeTeachers: 2, atRisk: 1 })
    }),
  )
})

it(
  "BL-08, ADR-0038 : le blog à admin et content, l'invitation à admin, les relances à admin et field",
  inRollback(async () => {
    const rights: Record<string, boolean[]> = {}
    for (const role of ["admin", "content", "field"] as const) {
      const { canManageBlog, canInvite, canManageCrm } = await homeOf(role)
      rights[role] = [canManageBlog, canInvite, canManageCrm]
    }
    expect(rights).toEqual({ admin: [true, true, true], content: [true, false, false], field: [false, false, true] })
  }),
)

describe("les directions retirées (ID-21)", () => {
  const removed = async (school: { id: number }, days: number, user: Parameters<typeof create<"users">>[1] = {}) => {
    const { id } = await create("users", { role: "school_admin", ...user })
    await create("school_staffs", { user_id: id, school_id: school.id, position: "head", archived_at: daysAgo(days), archived_by_id: id })
  }

  it(
    "six : les cinq plus récentes, chacune avec son établissement et sa date, puis « et 1 autre »",
    inRollback(async () => {
      at("2026-10-04T10:00:00Z")
      const bouake = await create("schools", { name: "Lycée Moderne de Bouaké" })
      const korhogo = await create("schools", { name: "Collège de Korhogo" })
      for (let index = 0; index < 6; index++)
        await removed(index % 2 === 0 ? bouake : korhogo, index + 1, {
          first_name: `Direction${index}`,
          last_name: "Koné",
          gender: index === 0 ? "female" : "male",
        })
      const { archivedStaff } = await homeOf()
      expect(archivedStaff.more).toBe(1)
      expect(archivedStaff.shown.map(({ name }) => name)).toEqual([0, 1, 2, 3, 4].map((index) => `Direction${index} Koné`))
      expect(archivedStaff.shown.slice(0, 2)).toEqual([
        {
          name: "Direction0 Koné",
          gender: "female",
          schoolPublicId: bouake.public_id,
          schoolName: "Lycée Moderne de Bouaké",
          archivedOn: "2026-10-03",
        },
        {
          name: "Direction1 Koné",
          gender: "male",
          schoolPublicId: korhogo.public_id,
          schoolName: "Collège de Korhogo",
          archivedOn: "2026-10-02",
        },
      ])
    }),
  )

  it(
    "field les voit, content non ; sans retrait, rien",
    inRollback(async () => {
      expect((await homeOf()).archivedStaff).toEqual({ shown: [], more: 0 })
      await removed(await create("schools"), 1)
      expect((await homeOf("field")).archivedStaff.shown).toHaveLength(1)
      expect((await homeOf("content")).archivedStaff).toEqual({ shown: [], more: 0 })
    }),
  )
})

it(
  "la page lit au plus 22 requêtes",
  inRollback(async () => {
    at(TUESDAY)
    for (let index = 0; index < 3; index++) await joinRequest()
    await deletionRequest("2026-12-06")
    await report(daysAgo(2))
    await logEvent("exercise_completed", { at: "2026-12-08", user_id: 1 })
    const team = await signInAs("team")
    expect((await statementsOf(() => team.get("/api/teams"))).length).toBeLessThanOrEqual(22)
  }),
)
