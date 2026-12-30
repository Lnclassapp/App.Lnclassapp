import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { EditFollowUpAssigneeModel } from "#contracts/teams/crm/follow-up-assignees.ts"
import type { FollowUpsModel, NewFollowUpModel, SchoolFollowUpsModel } from "#contracts/teams/crm/follow-ups.ts"
import assignees from "#server/api/teams/crm/follow-up-assignees.routes.ts"
import completions from "#server/api/teams/crm/follow-up-completions.routes.ts"
import followUps from "#server/api/teams/crm/follow-ups.routes.ts"
import { account, classroom, dayOf, daysAgo, exercised, followUp, interaction, pupil, TODAY } from "../../../../crm/queries/support.ts"
import { clientFor, expectRights, signInAs, testApp, visitor, withDatabase } from "../../../../support/index.ts"
import { invalid, modelOf, said, teamOnly } from "../taxonomy-support.ts"

withDatabase()
testApp([followUps, assignees, completions])
beforeEach(() => void vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`), toFake: ["Date"] }))
afterEach(() => void vi.useRealTimers())

const LIST = "/api/teams/follow-ups"
const ofSchool = ({ public_id }: { public_id: string }) => `/api/teams/schools/${public_id}/follow-ups` as const
const of = ({ public_id }: { public_id: string }) => `${LIST}/${public_id}` as const
const member = (team_role: "admin" | "field" | "content", given = {}) => create("users", { role: "team", team_role, ...given })
const reload = (id: number) => db().selectFrom("crm_follow_ups").selectAll().where("id", "=", id).executeTakeFirstOrThrow()

async function world() {
  const school = await create("schools", { name: "Lycée Classique" })
  const field = await signInAs("team", { team_role: "field" })
  const admin = await signInAs("team", { team_role: "admin" })
  const open = (given: Parameters<typeof followUp>[2] = {}, assigneeId = field.user.id) =>
    followUp(school.id, assigneeId, { due_on: dayOf(1), reason: "Rappeler la direction", created_by_id: field.user.id, ...given })
  return { school, field, admin, open }
}

describe("droits", () => {
  it(
    "CA-01 : admin et field seuls ; rien ne change pour les autres",
    inRollback(async () => {
      const { school, open } = await world()
      const record = await open()
      const body = { reason: "Rappeler", due_on: dayOf(1) }
      const routes = [
        [`GET ${ofSchool(school)}`, 200],
        [`GET ${ofSchool(school)}/new`, 200],
        [`POST ${ofSchool(school)}`, 422],
        [`GET ${LIST}`, 200],
        [`PATCH ${of(record)}/completion`, 200],
        [`GET ${of(record)}/assignee/edit`, 200],
        [`PATCH ${of(record)}/assignee`, 422],
      ] as const
      for (const [route, status] of routes) await expectRights(route, teamOnly(status), { body })

      const content = await clientFor(await member("content"))
      for (const [route] of routes) {
        const [verb = "", path = ""] = route.split(" ")
        const reply = verb === "GET" ? content.get(path) : verb === "POST" ? content.post(path, body) : content.patch(path, body)
        expect((await reply).status, route).toBe(403)
      }
      expect(await reload(record.id)).toMatchObject({ status: "open", assignee_id: record.assignee_id })
    }),
  )

  it(
    "une école ou une relance inconnue : 404",
    inRollback(async () => {
      const { field, admin } = await world()
      const unknown = { public_id: "unknown-public" }
      expect((await field.get(ofSchool(unknown))).status).toBe(404)
      expect((await field.get(`${ofSchool(unknown)}/new`)).status).toBe(404)
      expect((await field.post(ofSchool(unknown), {})).status).toBe(404)
      expect((await field.patch(`${of(unknown)}/completion`)).status).toBe(404)
      expect((await admin.get(`${of(unknown)}/assignee/edit`)).status).toBe(404)
      expect((await admin.patch(`${of(unknown)}/assignee`, {})).status).toBe(404)
      expect((await visitor().get(LIST)).status).toBe(401)
    }),
  )
})

describe("dans la fiche d'une école", () => {
  it(
    "le bloc liste ses relances ouvertes, sans celles des autres écoles ni celles qui sont faites",
    inRollback(async () => {
      const { school, field, admin, open } = await world()
      expect(await modelOf(field, ofSchool(school))).toEqual({ schoolPublicId: school.public_id, today: TODAY, followUps: [] })
      const record = await open()
      await open({ status: "done" })
      await followUp((await create("schools")).id, field.user.id, { reason: "Autre école" })
      const row = {
        publicId: record.public_id,
        assigneeName: `${field.user.first_name} ${field.user.last_name}`,
        dueOn: dayOf(1),
        reason: "Rappeler la direction",
        reassignable: false,
      }
      expect((await modelOf<SchoolFollowUpsModel>(field, ofSchool(school))).followUps).toEqual([row])
      expect((await modelOf<SchoolFollowUpsModel>(admin, ofSchool(school))).followUps).toEqual([{ ...row, reassignable: true }])
    }),
  )

  it(
    "nouvelle relance : dans 3 jours, pour le responsable de l'école, sinon pour moi",
    inRollback(async () => {
      const { school, field, admin } = await world()
      const model = () => modelOf<NewFollowUpModel>(field, `${ofSchool(school)}/new`)
      const mine = await model()
      expect(mine.values).toEqual({ due_on: dayOf(3), assignee_public_id: field.user.public_id })
      expect(mine.members.map(({ publicId }) => publicId).sort()).toEqual([field.user.public_id, admin.user.public_id].sort())
      await account(school.id, { owner_id: admin.user.id })
      expect((await model()).values.assignee_public_id).toBe(admin.user.public_id)
    }),
  )

  it(
    "CA-13 : la relance est planifiée, sa raison sans espace autour",
    inRollback(async () => {
      const { school, field } = await world()
      const body = { due_on: dayOf(1), assignee_public_id: field.user.public_id, reason: "  Rappeler la direction " }
      expect(await field.post(ofSchool(school), body)).toMatchObject(said("Relance créée"))
      const all = await db().selectFrom("crm_follow_ups").selectAll().execute()
      expect(all).toMatchObject([
        {
          school_id: school.id,
          assignee_id: field.user.id,
          due_on: dayOf(1),
          reason: "Rappeler la direction",
          created_by_id: field.user.id,
          status: "open",
        },
      ])
    }),
  )

  it(
    "une raison vide ou trop longue, une date absente, un destinataire inconnu : 422, un texte par champ, rien n'est écrit",
    inRollback(async () => {
      const { school, field } = await world()
      const refused = await field.post(ofSchool(school), { due_on: "", assignee_public_id: "unknown-public", reason: " " })
      expect(refused.status).toBe(422)
      expect(Object.keys((refused.json as { errors: object }).errors).sort()).toEqual(["assignee_public_id", "due_on", "reason"])
      const long = await field.post(ofSchool(school), {
        due_on: dayOf(1),
        assignee_public_id: field.user.public_id,
        reason: "x".repeat(201),
      })
      expect(long).toMatchObject(invalid({ reason: [expect.stringMatching(/trop long/)] as string[] }))
      expect(await db().selectFrom("crm_follow_ups").select("id").execute()).toEqual([])
    }),
  )
})

describe("la page « Relances »", () => {
  const signalsOf = async (client: Parameters<typeof modelOf>[0], query = "") =>
    (await modelOf<FollowUpsModel>(client, `${LIST}${query}`)).signals.rows

  it(
    "CA-13 : « Mes relances » : les miennes, les échues d'abord ; vide sans relance",
    inRollback(async () => {
      const { school, field, admin, open } = await world()
      const model = () => modelOf<FollowUpsModel>(field, `${LIST}?tab=mine`)
      expect(await model()).toMatchObject({ tab: "mine", mine: { rows: [], page: 1 }, orphans: null })
      await open({ reason: "Plus tard", due_on: dayOf(5) })
      await open({ reason: "En retard", due_on: dayOf(-2) })
      await open({ reason: "Celle de l'admin" }, admin.user.id)
      const { mine, today } = await model()
      expect(today).toBe(TODAY)
      expect(mine.rows.map(({ reason }) => reason)).toEqual(["En retard", "Plus tard"])
      expect(mine.rows[0]).toMatchObject({ schoolPublicId: school.public_id, schoolName: "Lycée Classique" })
    }),
  )

  it(
    "CA-15, CA-20 : « À relancer » par défaut, mes écoles et leurs raisons ; « Toutes les écoles » ajoute le responsable",
    inRollback(async () => {
      const { school, field, admin, open } = await world()
      expect(await signalsOf(field)).toEqual([])
      await account(school.id, { owner_id: field.user.id })
      await open({ due_on: dayOf(-1) })
      const other = await create("schools", { name: "Collège voisin" })
      await account(other.id, { owner_id: admin.user.id })
      await followUp(other.id, admin.user.id)

      const model = await modelOf<FollowUpsModel>(field, LIST)
      expect(model).toMatchObject({ tab: "signals", allSchools: false })
      expect(model.signals.rows).toEqual([
        { schoolPublicId: school.public_id, schoolName: "Lycée Classique", drenaName: expect.any(String) as string, reasons: ["overdue"] },
      ])
      const all = await modelOf<FollowUpsModel>(field, `${LIST}?scope=all`)
      expect(all).toMatchObject({ tab: "signals", allSchools: true })
      expect(all.signals.rows).toHaveLength(2)
      expect(all.signals.rows.find(({ schoolName }) => schoolName === "Collège voisin")?.ownerName).toContain(admin.user.first_name)
    }),
  )

  it(
    "CA-16 à CA-18 : perte d'usage, démo sans suite, inscrite sans démarrage",
    inRollback(async () => {
      const { school, field } = await world()
      await account(school.id, { owner_id: field.user.id, stage_changed_at: daysAgo(0) })
      await exercised((await pupil((await classroom(school)).id)).id, 20)
      expect((await signalsOf(field)).map(({ reasons }) => reasons)).toEqual([["usage_lost"]])

      const demo = await create("schools", { name: "Démo" })
      await account(demo.id, { owner_id: field.user.id, stage: "demo_done", stage_changed_at: daysAgo(8) })
      await interaction(demo.id, { author_id: field.user.id, occurred_at: daysAgo(8) })
      const idle = await create("schools", { name: "Inscrite" })
      await account(idle.id, { owner_id: field.user.id, stage_changed_at: daysAgo(0) })
      const teacher = await create("users", { role: "teacher" })
      await create("teacher_schools", { teacher_id: teacher.id, school_id: idle.id, primary: true, created_at: daysAgo(15) })
      const byName = Object.fromEntries((await signalsOf(field)).map(({ schoolName, reasons }) => [schoolName, reasons]))
      expect(byName).toMatchObject({ Démo: ["demo_stalled"], Inscrite: ["registered_idle"] })
    }),
  )

  it(
    "la page d'un onglet garde cet onglet ouvert ; un onglet interdit retombe sur « À relancer »",
    inRollback(async () => {
      const { field, admin } = await world()
      const tab = async (client: typeof field, query: string) => (await modelOf<FollowUpsModel>(client, `${LIST}?${query}`)).tab
      expect(await tab(field, "mine_page=1")).toBe("mine")
      expect(await tab(admin, "orphans_page=1")).toBe("orphans")
      expect(await tab(field, "tab=orphans")).toBe("signals")
      expect(await tab(admin, "tab=inconnu")).toBe("signals")
    }),
  )

  it(
    "CA-14 : l'admin seul voit « Sans destinataire », le destinataire parti sans nom",
    inRollback(async () => {
      const { field, admin, open } = await world()
      const gone = await member("field", { anonymized_at: new Date() })
      await open({ reason: "Orpheline" }, gone.id)
      expect((await field.get(LIST)).text).not.toContain("Orpheline")
      const model = await modelOf<FollowUpsModel>(admin, `${LIST}?tab=orphans`)
      expect(model.tab).toBe("orphans")
      expect(model.orphans?.rows).toMatchObject([{ reason: "Orpheline", assigneeName: null }])
    }),
  )
})

describe("« Faite »", () => {
  it(
    "CA-13 : la relance est close par qui clique ; une seconde fois ne change rien",
    inRollback(async () => {
      const { field, admin, open } = await world()
      const record = await open()
      expect(await field.patch(`${of(record)}/completion`)).toMatchObject(said("Relance marquée faite"))
      const done = await reload(record.id)
      expect(done).toMatchObject({ status: "done", done_by_id: field.user.id, done_at: expect.any(Date) as Date })
      vi.setSystemTime(Date.now() + 60_000)
      expect((await admin.patch(`${of(record)}/completion`)).status).toBe(200)
      expect(await reload(record.id)).toEqual(done)
    }),
  )
})

describe("réattribution", () => {
  it(
    "CA-14 : l'admin réattribue la relance d'un membre parti ; il n'est ni proposé ni choisi",
    inRollback(async () => {
      const { field, admin, open } = await world()
      const gone = await member("field", { anonymized_at: new Date() })
      const record = await open({}, gone.id)
      const model = await modelOf<EditFollowUpAssigneeModel>(admin, `${of(record)}/assignee/edit`)
      const ids = model.members.map(({ publicId }) => publicId)
      expect(ids).toContain(field.user.public_id)
      expect(ids).not.toContain(gone.public_id)
      expect(model).toMatchObject({ followUpPublicId: record.public_id, values: { assignee_public_id: null } })

      const reply = await admin.patch(`${of(record)}/assignee`, { assignee_public_id: field.user.public_id })
      expect(reply).toMatchObject(said(`Relance réattribuée à ${field.user.first_name} ${field.user.last_name}`))
      expect((await reload(record.id)).assignee_id).toBe(field.user.id)
      const again = await modelOf<EditFollowUpAssigneeModel>(admin, `${of(record)}/assignee/edit`)
      expect(again.values.assignee_public_id).toBe(field.user.public_id)
    }),
  )

  it(
    "CA-14 : un membre qui n'est pas le responsable de l'école ne peut ni ouvrir ni envoyer ; le responsable, si",
    inRollback(async () => {
      const { school, field, admin, open } = await world()
      const record = await open({}, admin.user.id)
      const { id } = await account(school.id, { owner_id: admin.user.id })
      const body = { assignee_public_id: field.user.public_id }
      expect((await field.get(`${of(record)}/assignee/edit`)).status).toBe(403)
      expect((await field.patch(`${of(record)}/assignee`, body)).status).toBe(403)
      expect((await reload(record.id)).assignee_id).toBe(admin.user.id)

      await db().updateTable("crm_accounts").set({ owner_id: field.user.id }).where("id", "=", id).execute()
      const refused = await field.patch(`${of(record)}/assignee`, { assignee_public_id: "unknown-public" })
      expect(refused).toMatchObject(invalid({ assignee_public_id: [expect.any(String) as string] }))
      expect((await reload(record.id)).assignee_id).toBe(admin.user.id)
      expect((await field.patch(`${of(record)}/assignee`, body)).status).toBe(200)
      expect((await reload(record.id)).assignee_id).toBe(field.user.id)
    }),
  )

  it(
    "une relance faite ne se réattribue plus : 404",
    inRollback(async () => {
      const { admin, open } = await world()
      const record = await open({ status: "done" })
      expect((await admin.get(`${of(record)}/assignee/edit`)).status).toBe(404)
      expect((await admin.patch(`${of(record)}/assignee`, {})).status).toBe(404)
    }),
  )
})
