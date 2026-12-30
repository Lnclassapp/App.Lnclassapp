import { db } from "@lnclass/db"
import { beforeAll, expect } from "vitest"
import type { DismissalReply } from "#contracts/communication/message-dismissals.ts"
import { t } from "#i18n/server.ts"
import dismissals from "#server/api/communication/message-dismissals.routes.ts"
import { clientFor, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import * as s from "./support.ts"

withDatabase()
beforeAll(() => void testApp(dismissals))

async function setting() {
  const lauriers = await s.school({ name: "Collège Les Lauriers" })
  const b3 = await s.classroom(lauriers)
  const awa = await s.student(b3.id)
  const kouassi = await s.teacher({ school: lauriers, classrooms: [b3] })
  const direction = await s.schoolAdmin(lauriers)
  const team = await s.teamMember()
  return {
    lauriers,
    awa,
    direction,
    team,
    fiches: await s.message(kouassi, { title: "Nouvelles fiches", audience: "classrooms", classrooms: [b3] }),
    devoirs: await s.message(direction, { title: "Devoirs communs", school_id: lauriers.id }),
    rentree: await s.message(team, { title: "Rentrée numérique", audience: "all" }),
  }
}
const path = (message: { public_id: string }) => `/api/announcements/${message.public_id}/dismissal`
const rows = () => db().selectFrom("message_dismissals").select(["message_id", "user_id"]).execute()
const REFUSED = { error: "forbidden", flash: { kind: "alert", message: t("communication.dismissal.refused") } }

s.check("AN-12 — masquer : la carte est marquée, la bande de l'accueil ne l'a plus", async () => {
  const { awa, fiches } = await setting()
  const { status, json } = await (await clientFor(awa)).post<DismissalReply>(path(fiches))
  expect(status).toBe(200)
  expect(await rows()).toEqual([{ message_id: fiches.id, user_id: awa.id }])
  expect(json.card).toMatchObject({ publicId: fiches.public_id, dismissed: true })
  expect(json.flash).toEqual({ kind: "info", title: "Annonce masquée", message: "Elle n'apparaît plus sur ton accueil." })
  expect([s.titles(json.carousel.cards), json.carousel.anyReadable]).toEqual([["Devoirs communs", "Rentrée numérique"], true])
})

s.check("AN-12 — « Annuler » : la carte et la bande la retrouvent", async () => {
  const { awa, fiches } = await setting()
  await s.dismiss(fiches.id, awa.id)
  const { status, json } = await (await clientFor(awa)).delete<DismissalReply>(path(fiches))
  expect([status, await rows(), json.card?.dismissed, json.flash]).toEqual([200, [], false, undefined])
  expect(s.titles(json.carousel.cards)).toContain("Nouvelles fiches")
})

s.check("AN-13 — une annonce officielle : refus expliqué, rien n'est écrit", async () => {
  const { awa, devoirs } = await setting()
  const reply = await (await clientFor(awa)).post(path(devoirs))
  expect([reply.status, reply.json, await rows()]).toEqual([403, REFUSED, []])
})

s.check("AN-13 — « Annuler » forgé sur une officielle : refusé, la ligne reste", async () => {
  const { awa, devoirs } = await setting()
  await s.dismiss(devoirs.id, awa.id)
  const reply = await (await clientFor(awa)).delete(path(devoirs))
  expect([reply.status, reply.json, (await rows()).length]).toEqual([403, REFUSED, 1])
})

s.check("une annonce que l'élève ne lit pas : 403 ; inconnue : 404 ; rien n'est écrit", async () => {
  const { awa, team } = await setting()
  const client = await clientFor(awa)
  expect((await client.post(path(await s.message(team, { audience: "teachers" })))).status).toBe(403)
  expect((await client.post(path({ public_id: "inconnu" }))).status).toBe(404)
  expect(await rows()).toEqual([])
})

s.check("l'enseignant masque une annonce aux enseignants ; une officielle lui est refusée", async () => {
  const { lauriers, team, direction } = await setting()
  const teacher = await s.teacher({ school: lauriers })
  const mine = await s.message(team, { title: "Conseil de classe", audience: "teachers" })
  const official = await s.message(direction, { audience: "teachers", school_id: lauriers.id })
  const client = await clientFor(teacher)
  const { status, json } = await client.post<DismissalReply>(path(mine))
  expect([status, s.titles(json.carousel.cards)]).toEqual([200, ["Devoirs communs", "Rentrée numérique"]])
  expect((await client.post(path(official))).status).toBe(403)
  expect(await rows()).toEqual([{ message_id: mine.id, user_id: teacher.id }])
})

s.check("l'enseignant ne masque ni l'annonce d'un autre établissement, ni celle de classes", async () => {
  const { lauriers, fiches } = await setting()
  const ailleurs = await s.school({ name: "Collège Ailleurs" })
  const elsewhere = await s.message(await s.schoolAdmin(ailleurs), { audience: "teachers", school_id: ailleurs.id })
  const client = await clientFor(await s.teacher({ school: lauriers }))
  for (const message of [elsewhere, fiches]) expect((await client.post(path(message))).status).toBe(403)
  expect(await rows()).toEqual([])
})

s.check("les droits : élève et enseignant seulement", async () => {
  const { rentree } = await setting()
  for (const verb of ["POST", "DELETE"] as const)
    await expectRights(`${verb} ${path(rentree)}` as "POST /", { visitor: 401, student: 200, teacher: 200, school_admin: 403, team: 403 })
})
