import { create } from "@lnclass/db/testing"
import { afterEach, beforeAll, beforeEach, expect, vi } from "vitest"
import type { ModerationModel } from "#contracts/communication/moderations.ts"
import moderations from "#server/api/communication/moderations.routes.ts"
import { clientFor, expectRights, testApp, type UserRow, withDatabase } from "../../../support/index.ts"
import * as s from "./support.ts"

const PATH = "/api/announcements/moderation"
const NOW = new Date("2026-10-04T12:00:00Z")
withDatabase()
beforeAll(() => void testApp(moderations))
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }))
afterEach(() => void vi.useRealTimers())

async function setting() {
  const lauriers = await s.school({ name: "Collège Les Lauriers", sigle: "CLL" })
  const lycee = await s.school({ name: "Lycée de Bouaké", sigle: "LYB" })
  const b3 = await s.classroom(lauriers)
  const terminale = await s.classroom(lycee)
  const svt = await create("materials", { name: "SVT" })
  const kouassi = await s.teacher({ school: lauriers, classrooms: [b3], materials: [svt], gender: "male", last_name: "Kouassi" })
  type Columns = Parameters<typeof s.message>[1]
  return {
    lauriers,
    kamate: await s.schoolAdmin(lauriers),
    fatou: await s.teamMember(),
    fiches: (columns: Columns = {}) =>
      s.message(kouassi, {
        title: "Nouvelles fiches",
        audience: "classrooms",
        classrooms: [b3],
        published_at: new Date("2026-10-03T08:00:00Z"),
        ends_at: new Date("2026-11-02T00:00:00Z"),
        ...columns,
      }),
    bouake: async () =>
      s.message(await s.teacher({ school: lycee, classrooms: [terminale] }), {
        title: "Fiches de Bouaké",
        audience: "classrooms",
        classrooms: [terminale],
        published_at: s.shift(NOW, -3 * s.HOUR),
      }),
    rentree: async () => s.message(await s.teamMember(), { title: "Rentrée numérique", audience: "all" }),
  }
}
const list = async (user: Pick<UserRow, "id" | "role">, query = "") => {
  const reply = await (await clientFor(user)).get<ModerationModel>(`${PATH}${query}`)
  expect(reply.status).toBe(200)
  return reply.json
}
const titles = ({ rows }: ModerationModel) => s.titles(rows.map(({ card }) => card))

s.check("AN-17 — la direction : les annonces des enseignants de son établissement, rien d'autre", async () => {
  const { lauriers, kamate, fiches, rentree, bouake } = await setting()
  const fiche = await fiches()
  await s.message(kamate, { title: "Devoirs communs", school_id: lauriers.id })
  await s.message(await s.schoolAdmin(lauriers), { title: "Réunion", school_id: lauriers.id })
  await rentree()
  await bouake()
  const model = await list(kamate)
  expect(model).toMatchObject({ q: "", page: 1, pages: 1 })
  expect(model.rows).toEqual([
    {
      card: expect.objectContaining({ publicId: fiche.public_id, lastName: "Kouassi", materials: "SVT" }),
      schoolName: "Collège Les Lauriers",
      status: "published",
      at: "2026-10-03T08:00:00.000Z",
      lastDay: "2026-11-01",
    },
  ])
})

s.check("AV-07, AV-08 — la carte garde son thème et le dessin de l'équipe", async () => {
  const { fatou, kamate, fiches } = await setting()
  const bus = await s.illustration("Bus scolaire", fatou)
  await fiches({ theme: "mangue", illustration: null, illustration_id: bus.id })
  expect((await list(kamate)).rows[0]?.card).toMatchObject({
    theme: "mangue",
    illustration: { viewBox: "0 0 64 64", shapes: [{ name: "rect" }] },
  })
})

s.check("une annonce programmée garde son heure", async () => {
  const { kamate, fiches } = await setting()
  await fiches({ status: "scheduled", published_at: new Date("2026-10-05T10:00:00Z") })
  expect((await list(kamate)).rows).toMatchObject([{ status: "scheduled", at: "2026-10-05T10:00:00.000Z" }])
})

s.check("AN-16 — l'équipe : toute annonce d'un autre auteur, une nationale sans établissement", async () => {
  const { fatou, fiches, rentree, bouake } = await setting()
  await fiches()
  await rentree()
  await bouake()
  await s.message(fatou, { title: "Les miennes", audience: "all" })
  const model = await list(fatou)
  expect(titles(model)).toEqual(["Rentrée numérique", "Fiches de Bouaké", "Nouvelles fiches"])
  expect(model.rows.map(({ schoolName }) => schoolName)).toEqual([null, "Lycée de Bouaké", "Collège Les Lauriers"])
})

s.check("l'équipe filtre par le nom ou le sigle de l'établissement ; la recherche revient, espaces réduites", async () => {
  const { fatou, fiches, rentree, bouake } = await setting()
  await fiches()
  await rentree()
  await bouake()
  const bySigle = await list(fatou, "?q=lyb")
  expect([titles(bySigle), bySigle.q]).toEqual([["Fiches de Bouaké"], "lyb"])
  const byName = await list(fatou, "?q=%20%20les%20%20%20lauriers%20")
  expect([titles(byName), byName.q]).toEqual([["Nouvelles fiches"], "les lauriers"])
  expect(titles(await list(fatou, "?q=Abidjan"))).toEqual([])
})

s.check("la recherche de la direction est ignorée", async () => {
  const { kamate, fiches } = await setting()
  await fiches()
  const model = await list(kamate, "?q=Abidjan")
  expect([titles(model), model.q]).toEqual([["Nouvelles fiches"], ""])
})

s.check("vingt par page, la plus récente d'abord", async () => {
  const { kamate, fiches } = await setting()
  for (let index = 0; index < 21; index += 1)
    await fiches({ title: `Annonce ${index}`, published_at: s.shift(NOW, -(index + 1) * s.MINUTE) })
  const first = await list(kamate)
  expect([first.rows.length, titles(first)[0], first.page, first.pages]).toEqual([20, "Annonce 0", 1, 2])
  expect(titles(await list(kamate, "?page=2"))).toEqual(["Annonce 20"])
})

s.check("les droits : direction et équipe", () =>
  expectRights(`GET ${PATH}`, { visitor: 401, student: 403, teacher: 403, school_admin: 200, team: 200 }),
)
