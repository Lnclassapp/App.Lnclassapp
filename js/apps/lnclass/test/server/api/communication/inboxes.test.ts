import { create } from "@lnclass/db/testing"
import { beforeAll, expect } from "vitest"
import type { InboxModel } from "#contracts/communication/inboxes.ts"
import inboxes from "#server/api/communication/inboxes.routes.ts"
import { config, configure } from "#server/config.ts"
import { clientFor, events, expectRights, testApp, type UserRow, withDatabase } from "../../../support/index.ts"
import * as s from "./support.ts"

const PATH = "/api/announcements"
withDatabase()
s.testStorage()
beforeAll(() => void testApp(inboxes))

async function setting() {
  const lauriers = await s.school({ name: "Collège Les Lauriers" })
  const b3 = await s.classroom(lauriers, { name: "3ème B" })
  const awa = await s.student(b3.id, { first_name: "Awa" })
  const svt = await create("materials", { name: "SVT" })
  const kouassi = await s.teacher({ school: lauriers, classrooms: [b3], materials: [svt], gender: "male", last_name: "Kouassi" })
  const kamate = await s.schoolAdmin(lauriers, { gender: "female", last_name: "Kamaté" })
  const fatou = await s.teamMember()
  type Columns = Parameters<typeof s.message>[1]
  return {
    lauriers,
    b3,
    awa,
    kouassi,
    kamate,
    fatou,
    fiches: (columns: Columns = {}) =>
      s.message(kouassi, { title: "Nouvelles fiches", audience: "classrooms", classrooms: [b3], ...columns }),
    devoirs: (columns: Columns = {}) => s.message(kamate, { title: "Devoirs communs", school_id: lauriers.id, ...columns }),
    rentree: (columns: Columns = {}) => s.message(fatou, { title: "Rentrée numérique", audience: "all", ...columns }),
  }
}
const inbox = async (user: Pick<UserRow, "id" | "role">, query = "") => {
  const reply = await (await clientFor(user)).get<InboxModel>(`${PATH}${query}`)
  expect(reply.status).toBe(200)
  return reply.json
}

s.check("AN-10 — toutes les lisibles de l'élève, la plus récente d'abord", async () => {
  const { awa, lauriers, fiches, devoirs, rentree } = await setting()
  const ago = (hours: number) => ({ published_at: s.shift(new Date(), -hours * s.HOUR) })
  await devoirs(ago(5))
  for (const [index, hours] of [3, 2, 1].entries()) await fiches({ title: `Fiches ${index + 1}`, ...ago(hours) })
  await rentree({ title: "Rentrée", audience: "students", school_id: lauriers.id, ...ago(4) })
  await rentree({ title: "Concours", audience: "students", school_id: lauriers.id, ...ago(6) })
  expect(s.titles((await inbox(awa)).cards)).toEqual(["Fiches 3", "Fiches 2", "Fiches 1", "Rentrée", "Devoirs communs", "Concours"])
})

s.check("AN-01, AN-03, AN-05 — une carte entière : signature, officielle ou non, sans identifiant interne", async () => {
  const { awa, fiches, devoirs, rentree } = await setting()
  const [fiche, devoir, rentre] = [await fiches({ body: "En ligne.", edited_at: new Date() }), await devoirs(), await rentree()]
  const { cards } = await inbox(awa)
  const of = (publicId: string) => cards.find((card) => card.publicId === publicId)
  expect(of(fiche.public_id)).toEqual({
    publicId: fiche.public_id,
    title: "Nouvelles fiches",
    body: "En ligne.",
    illustration: fiche.illustration,
    theme: "ciel",
    authorRole: "teacher",
    gender: "male",
    lastName: "Kouassi",
    materials: "SVT",
    official: false,
    image: false,
    audio: false,
    dismissed: false,
  })
  expect(of(devoir.public_id)).toMatchObject({ authorRole: "school_admin", gender: "female", lastName: "Kamaté", official: true })
  expect(of(rentre.public_id)).toMatchObject({ authorRole: "team", official: false })
})

s.check("un auteur anonymisé : ni civilité ni nom dans la réponse", async () => {
  const { awa, b3, lauriers } = await setting()
  const pc = await create("materials", { name: "Physique-Chimie" })
  const gone = await s.teacher({ school: lauriers, classrooms: [b3], materials: [pc], last_name: "Parti", anonymized_at: new Date() })
  await s.message(gone, { audience: "classrooms", classrooms: [b3] })
  expect((await inbox(awa)).cards).toMatchObject([{ gender: null, lastName: null, materials: "Physique-Chimie" }])
})

s.check("AN-12, AN-18 — masquée ; image et audio signalés par leur seule présence", async () => {
  const { awa, fiches, rentree } = await setting()
  const fiche = await fiches()
  await rentree()
  await s.attach(fiche.id, "image", s.fixture("photos/photo.png"), "image/png")
  await s.attach(fiche.id, "audio", s.AUDIO, "audio/mpeg")
  await s.dismiss(fiche.id, awa.id)
  const { cards } = await inbox(awa)
  expect(cards.map(({ title, image, audio, dismissed }) => [title, image, audio, dismissed]).sort()).toEqual([
    ["Nouvelles fiches", true, true, true],
    ["Rentrée numérique", false, false, false],
  ])
})

s.check("AV-07, AV-08, AV-10 — le thème de l'annonce, et le dessin de l'équipe, même retiré, en ses seules formes", async () => {
  const { awa, fatou, fiches } = await setting()
  const shapes = [{ name: "circle", attributes: { cx: "32", cy: "32", r: "20" }, children: [] }]
  const bus = await s.illustration("Bus scolaire", fatou, { shapes: JSON.stringify(shapes), retired_at: new Date() })
  await fiches({ theme: "mangue", illustration: null, illustration_id: bus.id })
  expect((await inbox(awa)).cards).toMatchObject([{ theme: "mangue" }])
  expect((await inbox(awa)).cards[0]?.illustration).toEqual({ viewBox: "0 0 64 64", shapes })
})

s.check("AN-08, AN-19 — ni terminée ni archivée", async () => {
  const { awa, fiches, devoirs, rentree } = await setting()
  await fiches({ published_at: s.shift(new Date(), -31 * s.DAY), ends_at: s.shift(new Date(), -s.MINUTE) })
  await devoirs({ status: "archived" })
  await rentree()
  expect(s.titles((await inbox(awa)).cards)).toEqual(["Rentrée numérique"])
})

s.check("AN-11 — rien à lire : aucune carte, une page", async () => {
  const { awa } = await setting()
  expect(await inbox(awa)).toMatchObject({ cards: [], page: 1, pages: 1 })
})

s.check(
  "AN-05 — l'enseignant reçoit ce qui est pour les enseignants, jamais une annonce de classes ; ses onglets suivent le pilote",
  async () => {
    const { kouassi, kamate, fatou, lauriers, fiches } = await setting()
    await fiches()
    await s.message(kamate, { title: "Conseil de classe", audience: "teachers", school_id: lauriers.id })
    await s.message(fatou, { title: "Formation", audience: "teachers", theme: "lavande" })
    const { cards, teacherAnnouncements } = await inbox(kouassi)
    expect([s.titles(cards).sort(), teacherAnnouncements]).toEqual([["Conseil de classe", "Formation"], false])
    expect(cards.find(({ title }) => title === "Formation")?.theme).toBe("lavande")

    const before = config()
    configure({ ...before, pilotFlags: { ...before.pilotFlags, teacherAnnouncementsEnabled: true } })
    try {
      expect((await inbox(kouassi)).teacherAnnouncements).toBe(true)
    } finally {
      configure(before)
    }
  },
)

s.check("AN-02, AN-03 — la direction reçoit ce qui est pour les directions de son établissement, rien d'autre", async () => {
  const { kamate, fatou, lauriers } = await setting()
  await s.message(fatou, { title: "Concours de maths", school_id: lauriers.id })
  expect((await inbox(kamate)).cards).toEqual([])
  await s.message(fatou, { title: "Réunion des directions", audience: "school_admins", school_id: lauriers.id })
  await s.message(fatou, { title: "Réunion à Bouaké", audience: "school_admins", school_id: (await s.school()).id })
  expect(s.titles((await inbox(kamate)).cards)).toEqual(["Réunion des directions"])
})

s.check("une page forgée (page[]=2, page[a]=1) rend la première", async () => {
  const { awa, rentree } = await setting()
  await rentree()
  for (const query of ["?page[]=2", "?page[a]=1"]) expect(s.titles((await inbox(awa, query)).cards), query).toEqual(["Rentrée numérique"])
})

s.check("vingt cartes par page", async () => {
  const { awa, rentree } = await setting()
  for (let index = 0; index < 21; index += 1)
    await rentree({ title: `Annonce ${index}`, published_at: s.shift(new Date(), -(index + 1) * s.MINUTE) })
  const first = await inbox(awa)
  expect([first.cards.length, first.page, first.pages]).toEqual([20, 1, 2])
  expect(s.titles((await inbox(awa, "?page=2")).cards)).toEqual(["Annonce 20"])
})

s.check("la première ouverture de chaque annonce s'écrit une fois ; une masquée ne compte pas", async () => {
  const { awa, fiches, rentree } = await setting()
  const fiche = await fiches()
  await s.attach(fiche.id, "audio", s.AUDIO, "audio/mpeg")
  await s.dismiss((await rentree()).id, awa.id)
  await inbox(awa)
  await inbox(awa)
  expect((await events("announcement_viewed")).map(({ user_id, properties }) => [user_id, properties])).toEqual([
    [awa.id, { has_audio: true }],
  ])
})

s.check("l'équipe part à « Mes annonces » ; un visiteur, à la connexion", async () => {
  const reply = await (await clientFor(await s.teamMember())).get(PATH)
  expect([reply.status, reply.json]).toEqual([200, { redirect: "/announcements/mine" }])
  await expectRights(`GET ${PATH}`, { visitor: 401, student: 200, teacher: 200, school_admin: 200, team: 200 })
})
