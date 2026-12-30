import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { ShowUser } from "@lnclass/domain/analytics/use-cases/show-user"
import { failure } from "@lnclass/domain/shared/result"
import pg from "pg"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { InterviewConflict } from "#contracts/teams/cockpit/user-interviews.ts"
import interviews from "#server/api/teams/cockpit/user-interviews.routes.ts"
import { expectRights, type SignedInClient, signInAs, testApp, visitor, withDatabase } from "../../../../support/index.ts"

withDatabase()
testApp(interviews)

const NOW = new Date("2026-12-10T14:05:00Z")
const pathOf = (publicId: string) => `/api/teams/dashboard/users/${publicId}/interview` as const

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }))
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const check = (title: string, body: () => Promise<void>) => it(title, inRollback(body))
const row = () => db().selectFrom("analytics_user_interviews").selectAll().executeTakeFirst()
/** La version affichée à l'ouverture de la fiche. */
const version = async () => (await row())?.updated_at.toISOString() ?? ""
const setup = async () => ({
  member: await signInAs("team", { first_name: "Fatou" }),
  student: await create("users", { first_name: "Awa", last_name: "Koné", contact: "0701020304" }),
})
type Sent = { step?: unknown; notes?: unknown; version?: unknown }
const save = async (member: SignedInClient, { public_id }: { public_id: string }, sent: Sent) =>
  member.patch<InterviewConflict>(pathOf(public_id), { version: await version(), ...sent })
const kept = (user_id: number) =>
  create("analytics_user_interviews", { user_id, notes: "à garder", contacted_at: null, interviewed_at: null, updated_at: NOW })

check("contacté : retour à la fiche avec le message, la ligne porte l'équipier", async () => {
  const { member, student } = await setup()
  const reply = await save(member, student, { step: "contacted" })
  expect([reply.status, reply.json]).toEqual([
    200,
    { redirect: `/teams/dashboard/users/${student.public_id}#interview`, flash: { kind: "notice", message: "Suivi enregistré" } },
  ])
  expect(await row()).toMatchObject({ user_id: student.id, contacted_at: NOW, interviewed_at: null, updated_by_id: member.user.id })
})

check("entretien fait, avec ses notes ; le contact est daté aussi", async () => {
  const { member, student } = await setup()
  expect((await save(member, student, { step: "interviewed", notes: "Veut plus de quiz" })).status).toBe(200)
  expect(await row()).toMatchObject({ notes: "Veut plus de quiz", contacted_at: NOW, interviewed_at: NOW })
})

check("contacté avec un texte écrit aussi les notes", async () => {
  const { member, student } = await setup()
  await save(member, student, { step: "contacted", notes: "Rappeler jeudi" })
  expect(await row()).toMatchObject({ notes: "Rappeler jeudi", contacted_at: NOW })
})

check("deux équipiers partis de la même lecture : le second reçoit 409 et la fiche du premier, rien n'est écrasé", async () => {
  const { member, student } = await setup()
  await save(member, student, { step: "notes", notes: "Base" })
  const opened = await version()
  vi.setSystemTime(NOW.getTime() + 60_000)
  expect((await save(member, student, { step: "notes", notes: "Version de Fatou", version: opened })).status).toBe(200)
  vi.setSystemTime(NOW.getTime() + 120_000)
  const reply = await save(member, student, { step: "notes", notes: "Version de l'autre", version: opened })
  expect(reply.status).toBe(409)
  expect(reply.json.errors.base[0]).toContain("Un autre équipier a modifié cette fiche")
  expect(reply.json.sheet).toMatchObject({
    interview: { notes: "Version de Fatou", updatedAt: await version() },
    editorName: "Fatou",
    usage: { publicId: student.public_id },
  })
  expect((await row())?.notes).toBe("Version de Fatou")
})

check("les notes seules gardent l'état", async () => {
  const { member, student } = await setup()
  await save(member, student, { step: "notes", notes: "À rappeler" })
  expect(await row()).toMatchObject({ notes: "À rappeler", contacted_at: null })
})

check("2 001 caractères : 422 sous le champ, rien n'est écrit", async () => {
  const { member, student } = await setup()
  const reply = await save(member, student, { step: "notes", notes: "a".repeat(2001) })
  expect([reply.status, reply.json]).toMatchObject([422, { errors: { notes: ["2 000 caractères au plus"] } }])
  expect(await row()).toBeUndefined()
})

check("une fiche refusée qui ne se relit pas répond 500, disparue 404", async () => {
  const { member, student } = await setup()
  const long = { step: "notes", notes: "a".repeat(2001) }
  const sheet = vi.spyOn(ShowUser.prototype, "call").mockRejectedValue(new pg.DatabaseError("boom", 4, "error"))
  expect((await save(member, student, long)).status).toBe(500)
  sheet.mockResolvedValue(failure("not_found"))
  expect((await save(member, student, long)).status).toBe(404)
  expect(await row()).toBeUndefined()
})

check("une version illisible ne correspond à aucune ligne : conflit, rien n'est écrasé", async () => {
  const { member, student } = await setup()
  await kept(student.id)
  expect((await save(member, student, { step: "notes", notes: "écrasé ?", version: "pas une date" })).status).toBe(409)
  expect((await row())?.notes).toBe("à garder")
})

check("des notes absentes ou qui ne sont pas un texte sont refusées ; un texte vide efface", async () => {
  const { member, student } = await setup()
  await kept(student.id)
  expect((await member.patch(pathOf(student.public_id), { step: "notes" })).status).toBe(422)
  expect((await member.patch(pathOf(student.public_id), { step: "notes", notes: ["x"] })).status).toBe(422)
  expect((await row())?.notes).toBe("à garder")
  expect((await save(member, student, { step: "notes", notes: "" })).status).toBe(200)
  expect((await row())?.notes).toBe("")
})

check("une étape inconnue est refusée sans rien écrire", async () => {
  const { member, student } = await setup()
  expect((await save(member, student, { step: "deleted" })).status).toBe(422)
  expect(await row()).toBeUndefined()
})

check("l'équipe seule écrit : 404 pour les autres comptes, la connexion pour un visiteur", async () => {
  const { student } = await setup()
  await expectRights(
    `PATCH ${pathOf(student.public_id)}`,
    { visitor: 401, student: 404, teacher: 404, school_admin: 404, team: 200 },
    { body: { step: "contacted", version: "" } },
  )
  await visitor().patch(pathOf(student.public_id), { step: "contacted" })
  expect(await row()).toBeUndefined()
})

check("une personne inconnue, anonymisée ou de l'équipe est une page introuvable", async () => {
  const { member } = await setup()
  const gone = await create("users", { anonymized_at: NOW })
  for (const public_id of ["nope", gone.public_id, member.user.public_id])
    expect((await save(member, { public_id }, { step: "contacted" })).status, public_id).toBe(404)
  expect(await row()).toBeUndefined()
})
