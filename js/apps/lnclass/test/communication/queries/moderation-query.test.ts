import { create, inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import type { PageParam } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import { ModerationQuery } from "#server/infrastructure/communication/queries/moderation-query.ts"
import {
  actorOf,
  at,
  classroom,
  DAY,
  database,
  file,
  HOUR,
  MINUTE,
  message,
  queriesOf,
  school,
  schoolAdmin,
  shift,
  student,
  teacher,
  teamMember,
  type User,
} from "./support.ts"

database()
const NOW = at(10, 4, 10)
const ago = (milliseconds: number) => shift(NOW, -milliseconds)
const query = new ModerationQuery()
type Columns = Parameters<typeof message>[1]

const page = async (user: User, { q = null, number = 1 }: { q?: string | null; number?: PageParam } = {}) =>
  query.page({ actor: await actorOf(user), q, page: number, now: NOW })
const titles = async (user: User, q: string | null = null) => (await page(user, { q })).rows.map((row) => row.card.title)

async function world() {
  const lauriers = await school({ name: "Collège Les Lauriers", sigle: "CLL" })
  const bouake = await school({ name: "Lycée de Bouaké", sigle: "LYB" })
  const b3 = await classroom(lauriers, { name: "3ème B" })
  const kouassi = await teacher({ classrooms: [b3], materials: [await create("materials", { name: "SVT" })], last_name: "Kouassi" })
  const terminale = await classroom(bouake, { name: "Terminale D" })
  const traore = await teacher({ classrooms: [terminale], last_name: "Traoré" })
  const kamate = await schoolAdmin(lauriers, { last_name: "Kamaté" })
  const fatou = await teamMember({ first_name: "Fatou" })
  return {
    lauriers,
    bouake,
    b3,
    kouassi,
    kamate,
    fatou,
    fiches: (title = "Nouvelles fiches", columns: Columns = {}) =>
      message(kouassi, { title, audience: "classrooms", classrooms: [b3], published_at: ago(HOUR), ...columns }),
    fromBouake: () =>
      message(traore, { title: "Fiches de Bouaké", audience: "classrooms", classrooms: [terminale], published_at: ago(5 * HOUR) }),
    devoirs: () => message(kamate, { title: "Devoirs communs", school_id: lauriers.id, published_at: ago(2 * HOUR) }),
    rentree: (columns: Columns = {}) =>
      message(fatou, { title: "Rentrée numérique", audience: "all", published_at: ago(4 * HOUR), ...columns }),
  }
}

test(
  "AN-16 : l'équipe voit les annonces programmées ou publiées des autres, la plus récente d'abord",
  inRollback(async () => {
    const { lauriers, fatou, fiches, devoirs, fromBouake, rentree } = await world()
    await fiches()
    await devoirs()
    await fromBouake()
    await rentree()
    await message(await teamMember(), { title: "Concours de maths", school_id: lauriers.id, published_at: ago(3 * HOUR) })
    await fiches("Sortie au musée", { status: "scheduled", published_at: shift(NOW, DAY) })

    const expected = ["Sortie au musée", "Nouvelles fiches", "Devoirs communs", "Concours de maths", "Fiches de Bouaké"]
    expect(await titles(fatou)).toEqual(expected)
  }),
)

test(
  "AN-16 : ni brouillon, ni archivée, ni retirée, ni terminée",
  inRollback(async () => {
    const { fatou, fiches } = await world()
    await fiches("Brouillon", { status: "draft", published_at: null })
    await fiches("Archivée", { status: "archived" })
    await fiches("Retirée", { status: "withdrawn" })
    await fiches("Terminée", { published_at: ago(40 * DAY) })
    await fiches("Dernier jour", { published_at: ago(30 * DAY - MINUTE) })

    expect(await titles(fatou)).toEqual(["Dernier jour"])
  }),
)

test(
  "AN-17 : la direction ne voit que les annonces des enseignants de son établissement, sans filtre",
  inRollback(async () => {
    const { lauriers, bouake, fatou, kamate, fiches, devoirs, fromBouake, rentree } = await world()
    await fiches()
    await fiches("Sortie au musée", { status: "scheduled", published_at: shift(NOW, DAY) })
    await devoirs()
    await message(await schoolAdmin(lauriers, { last_name: "Diallo" }), { school_id: lauriers.id, published_at: ago(HOUR) })
    await rentree()
    await message(fatou, { title: "Concours de maths", school_id: lauriers.id, published_at: ago(HOUR) })
    await fromBouake()

    expect(await titles(kamate)).toEqual(["Sortie au musée", "Nouvelles fiches"])
    expect(await titles(kamate, "Bouaké")).toEqual(["Sortie au musée", "Nouvelles fiches"])
    expect(await titles(await schoolAdmin(bouake))).toEqual(["Fiches de Bouaké"])
  }),
)

test(
  "l'équipe filtre par le nom ou le sigle de l'établissement, sans casse ni accents ; une nationale ne répond jamais",
  inRollback(async () => {
    const { fatou, fiches, devoirs, fromBouake, rentree } = await world()
    await fiches()
    await devoirs()
    await fromBouake()
    await rentree()

    expect(await titles(fatou, "college LES lauriers")).toEqual(["Nouvelles fiches", "Devoirs communs"])
    expect(await titles(fatou, " lyb ")).toEqual(["Fiches de Bouaké"])
    expect(await titles(fatou, "Bouake")).toEqual(["Fiches de Bouaké"])
    expect(await titles(fatou, "Abidjan")).toEqual([])
    expect(await titles(fatou, "  ")).toEqual(["Nouvelles fiches", "Devoirs communs", "Fiches de Bouaké"])
  }),
)

test(
  "un enseignant ou un élève n'a rien à modérer",
  inRollback(async () => {
    const { b3, fiches } = await world()
    await fiches()
    await message(await teacher({ classrooms: [b3] }), { audience: "classrooms", classrooms: [b3], published_at: ago(HOUR) })

    expect(await titles(await teacher({ classrooms: [b3] }))).toEqual([])
    expect(await titles(await student(b3.id))).toEqual([])
  }),
)

test(
  "une ligne : la carte de « Reçues », son établissement, son état et ses dates",
  inRollback(async () => {
    const { fiches, rentree } = await world()
    const row = await fiches(undefined, { edited_at: ago(10 * MINUTE) })
    await file(row.id, "audio")
    await rentree({ published_at: at(10, 3, 8), ends_at: at(11, 2) })
    await fiches("Sortie au musée", { status: "scheduled", published_at: at(10, 5, 10), ends_at: at(11, 1) })

    const { rows } = await page(await teamMember())
    const found = Object.fromEntries(rows.map(({ card, ...rest }) => [card.title, rest]))
    expect(rows.find(({ card }) => card.title === "Nouvelles fiches")?.card).toMatchObject({
      publicId: row.public_id,
      authorRole: "teacher",
      lastName: "Kouassi",
      materials: [{ name: "SVT" }],
      audio: true,
      edited: true,
      dismissed: false,
    })
    expect(found).toEqual({
      "Nouvelles fiches": { schoolName: "Collège Les Lauriers", status: "published", at: ago(HOUR), lastDay: "2026-11-03" },
      "Rentrée numérique": { schoolName: null, status: "published", at: at(10, 3, 8), lastDay: "2026-11-01" },
      "Sortie au musée": { schoolName: "Collège Les Lauriers", status: "scheduled", at: at(10, 5, 10), lastDay: "2026-10-31" },
    })
  }),
)

test(
  "vingt par page ; une page hors bornes donne la plus proche ; rien à modérer donne une page vide",
  inRollback(async () => {
    const { fatou, fiches } = await world()
    expect(await page(fatou)).toEqual({ rows: [], page: 1, pages: 1 })

    for (let index = 0; index < 21; index++) await fiches(`Annonce ${index}`, { published_at: ago((index + 1) * MINUTE) })
    const first = await page(fatou)
    expect([first.rows.length, first.page, first.pages, first.rows[0]?.card.title]).toEqual([20, 1, 2, "Annonce 0"])
    const second = await page(fatou, { number: 2 })
    expect([second.rows.map((row) => row.card.title), second.page]).toEqual([["Annonce 20"], 2])
    expect((await page(fatou, { number: 9 })).page).toBe(2)
    expect((await page(fatou, { number: ["2"] })).page).toBe(1)
  }),
)

test(
  "autant de requêtes quel que soit le nombre d'annonces et de fichiers",
  inRollback(async () => {
    const { fatou, fiches, devoirs, fromBouake } = await world()
    const actor = await actorOf(fatou)
    const moderated = () => queriesOf(() => query.page({ actor, q: "lauriers", page: 1, now: NOW }))
    await fiches()
    const few = (await moderated()).statements.length
    for (let index = 0; index < 6; index++) await file((await fiches(`Annonce ${index}`)).id, "image")
    await devoirs()
    await fromBouake()

    const { result, statements } = await moderated()
    expect(result.rows).toHaveLength(8)
    expect(statements).toHaveLength(few)
    expect(few).toBeLessThanOrEqual(4)
  }),
)
