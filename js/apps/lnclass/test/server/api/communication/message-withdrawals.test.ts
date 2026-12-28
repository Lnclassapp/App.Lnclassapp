import { db } from "@lnclass/db"
import { afterEach, beforeAll, beforeEach, expect, vi } from "vitest"
import type { InboxModel } from "#contracts/communication/inboxes.ts"
import inboxes from "#server/api/communication/inboxes.routes.ts"
import files from "#server/api/communication/message-files.routes.ts"
import withdrawals from "#server/api/communication/message-withdrawals.routes.ts"
import { clientFor, expectRights, testApp, type UserRow, withDatabase } from "../../../support/index.ts"
import * as s from "./support.ts"

const NOW = new Date("2026-10-04T12:00:00Z")
withDatabase()
s.testStorage()
beforeAll(() => void testApp([withdrawals, inboxes, files]))
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }))
afterEach(() => void vi.useRealTimers())

async function setting() {
  const lauriers = await s.school({ name: "Collège Les Lauriers" })
  const b3 = await s.classroom(lauriers)
  const awa = await s.student(b3.id)
  const kouassi = await s.teacher({ school: lauriers, classrooms: [b3] })
  const kamate = await s.schoolAdmin(lauriers)
  const fatou = await s.teamMember()
  const fiches = await s.message(kouassi, { audience: "classrooms", classrooms: [b3], published_at: s.shift(NOW, -s.DAY) })
  await s.attach(fiches.id, "audio", s.AUDIO, "audio/mpeg")
  return { lauriers, b3, awa, kouassi, kamate, fatou, fiches }
}
const withdraw = async (user: Pick<UserRow, "id" | "role">, publicId: string) =>
  (await clientFor(user)).post(`/api/announcements/${publicId}/withdrawal`)
const row = (id: number) =>
  db().selectFrom("messages").select(["status", "withdrawn_at", "withdrawn_by_id"]).where("id", "=", id).executeTakeFirstOrThrow()
const audits = () =>
  db().selectFrom("audit_events").select(["actor_id", "subject_id", "metadata"]).where("action", "=", "message.withdrawn").execute()

s.check("AN-16 — l'équipe retire l'annonce d'un enseignant : message, état et journal", async () => {
  const { fatou, kouassi, fiches } = await setting()
  const reply = await withdraw(fatou, fiches.public_id)
  expect([reply.status, reply.json]).toEqual([200, { flash: { kind: "notice", message: "Annonce retirée." } }])
  expect(await row(fiches.id)).toEqual({ status: "withdrawn", withdrawn_at: NOW, withdrawn_by_id: fatou.id })
  expect(await audits()).toEqual([{ actor_id: fatou.id, subject_id: fiches.id, metadata: { author_id: kouassi.id } }])
})

s.check("AN-16 — retirée, l'élève ne lit plus ni l'annonce ni son audio", async () => {
  const { fatou, awa, fiches } = await setting()
  const client = await clientFor(awa)
  const read = async () => [
    (await client.get<InboxModel>("/api/announcements")).json.cards.length,
    (await client.get(`/announcements/${fiches.public_id}/audio`)).status,
  ]
  expect(await read()).toEqual([1, 200])
  await withdraw(fatou, fiches.public_id)
  expect(await read()).toEqual([0, 404])
})

s.check("AN-17 — la direction retire l'annonce d'un enseignant de son établissement", async () => {
  const { kamate, fiches } = await setting()
  expect((await withdraw(kamate, fiches.public_id)).status).toBe(200)
  expect(await row(fiches.id)).toMatchObject({ status: "withdrawn", withdrawn_by_id: kamate.id })
  expect((await audits()).map((audit) => audit.actor_id)).toEqual([kamate.id])
})

s.check("AN-17 — 404 pour un enseignant d'ailleurs, l'équipe et une autre direction ; rien ne change", async () => {
  const { kamate, fatou, lauriers } = await setting()
  const terminale = await s.classroom(await s.school({ name: "Lycée de Bouaké" }))
  const others = [
    await s.message(await s.teacher({ classrooms: [terminale] }), { audience: "classrooms", classrooms: [terminale] }),
    await s.message(fatou, { audience: "all" }),
    await s.message(await s.schoolAdmin(lauriers), { school_id: lauriers.id }),
  ]
  for (const { id, public_id } of others) {
    const reply = await withdraw(kamate, public_id)
    expect([reply.status, reply.json, (await row(id)).status]).toEqual([404, { error: "not_found" }, "published"])
  }
  expect(await audits()).toEqual([])
})

s.check("AN-17, B-029 — 404 : un enseignant pour un collègue, un brouillon même pour l'équipe, une annonce inconnue", async () => {
  const { lauriers, b3, kouassi, fatou } = await setting()
  const colleague = await s.message(await s.teacher({ school: lauriers, classrooms: [b3] }), { audience: "classrooms", classrooms: [b3] })
  const draft = await s.message(kouassi, { audience: "classrooms", classrooms: [b3], status: "draft" })
  expect((await withdraw(kouassi, colleague.public_id)).status).toBe(404)
  expect((await withdraw(fatou, draft.public_id)).status).toBe(404)
  expect((await withdraw(fatou, "inconnue")).status).toBe(404)
  expect([(await row(colleague.id)).status, (await row(draft.id)).status, await audits()]).toEqual(["published", "draft", []])
})

s.check("déjà retirée : 404, un seul fait au journal", async () => {
  const { fatou, fiches } = await setting()
  await withdraw(fatou, fiches.public_id)
  expect((await withdraw(fatou, fiches.public_id)).status).toBe(404)
  expect(await audits()).toHaveLength(1)
})

s.check("les droits : jamais l'élève ni un visiteur", async () => {
  const { fiches } = await setting()
  await expectRights(`POST /api/announcements/${fiches.public_id}/withdrawal`, {
    visitor: 401,
    student: 403,
    teacher: 404,
    school_admin: 404,
    team: 200,
  })
  expect((await row(fiches.id)).status).toBe("published")
})
