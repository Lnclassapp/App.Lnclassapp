import { db } from "@lnclass/db"
import { afterEach, beforeAll, beforeEach, expect, vi } from "vitest"
import type { AuthoredMessagesModel } from "#contracts/communication/authored-messages.ts"
import authoredMessages from "#server/api/communication/authored-messages.routes.ts"
import archives from "#server/api/communication/message-archives.routes.ts"
import { clientFor, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import * as s from "./support.ts"

const NOW = new Date("2026-10-04T12:00:00Z")
withDatabase()
beforeAll(() => void testApp([archives, authoredMessages]))
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }))
afterEach(() => void vi.useRealTimers())

async function setting(columns: Parameters<typeof s.message>[1] = {}) {
  const lauriers = await s.school()
  const kamate = await s.schoolAdmin(lauriers)
  const message = await s.message(kamate, { school_id: lauriers.id, ...columns })
  return { lauriers, kamate, message, address: `/api/announcements/${message.public_id}/archive` }
}
const statusOf = async (id: number) =>
  (await db().selectFrom("messages").select("status").where("id", "=", id).executeTakeFirstOrThrow()).status
const back = (kind: string, message: string) => ({ status: 200, json: { redirect: "/announcements/mine", flash: { kind, message } } })

s.check("AN-19 — son auteur l'archive : retour à « Mes annonces », avec un message", async () => {
  const { kamate, message, address } = await setting()
  const client = await clientFor(kamate)
  expect(await client.post(address)).toMatchObject(back("notice", "Annonce archivée."))
  expect(await statusOf(message.id)).toBe("archived")
  const { rows } = (await client.get<AuthoredMessagesModel>("/api/announcements/mine")).json
  expect(rows).toMatchObject([{ status: "archived", at: NOW.toISOString(), manageable: false }])
})

s.check("AN-19 — déjà archivée : une alerte", async () => {
  const { kamate, address } = await setting({ status: "archived" })
  expect(await (await clientFor(kamate)).post(address)).toMatchObject(back("alert", "Cette annonce est déjà archivée ou retirée."))
})

s.check("AN-15 — une autre direction, l'équipe, un enseignant : 404 ; élève et visiteur refusés ; rien ne change", async () => {
  const { lauriers, message, address } = await setting()
  expect((await (await clientFor(await s.schoolAdmin(lauriers))).post(address)).status).toBe(404)
  await expectRights(
    `POST ${address as `/${string}`}`,
    { visitor: 401, student: 403, teacher: 404, team: 404 },
    { options: { schoolId: lauriers.id } },
  )
  expect(await statusOf(message.id)).toBe("published")
})
