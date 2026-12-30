import { create, inRollback } from "@lnclass/db/testing"
import { Illustration } from "@lnclass/domain/communication/entities/illustration"
import { expect, test } from "vitest"
import type { PageParam } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import { InboxQuery, type MessageCard } from "#server/infrastructure/communication/queries/inbox-query.ts"
import { ReadableMessages } from "#server/infrastructure/communication/queries/readable-messages.ts"
import {
  actorOf,
  classroom,
  DAY,
  database,
  dismiss,
  file,
  HOUR,
  illustration,
  MINUTE,
  message,
  pick,
  queriesOf,
  school,
  schoolAdmin,
  shift,
  student,
  teacher,
  teaches,
  teamMember,
  type User,
  update,
} from "./support.ts"

database()
const query = new InboxQuery()
type Options = { ago?: number } & Omit<NonNullable<Parameters<typeof message>[1]>, "title">

async function world() {
  const now = new Date()
  const lauriers = await school({ name: "Collège Les Lauriers" })
  const troisieme = await classroom(lauriers, { name: "3ème B" })
  const awa = await student(troisieme.id)
  const svt = await create("materials", { name: "SVT" })
  const kouassi = await teacher({ classrooms: [troisieme], materials: [svt], gender: "male", last_name: "Kouassi" })
  const kamate = await schoolAdmin(lauriers, { gender: "female", last_name: "Kamaté" })
  const fatou = await teamMember()
  const published = ({ ago = HOUR, ...columns }: Options) => ({ published_at: shift(now, -ago), ...columns })
  const reader = async (user: User = awa) => new ReadableMessages().readerFor({ actor: await actorOf(user) })
  return {
    now,
    lauriers,
    troisieme,
    awa,
    svt,
    kouassi,
    fatou,
    reader,
    direction: (title: string, options: Options = {}) => message(kamate, { title, school_id: lauriers.id, ...published(options) }),
    lesson: (title: string, options: Options = {}) =>
      message(kouassi, { title, audience: "classrooms", classrooms: [troisieme], ...published(options) }),
    team: (title: string, options: Options = {}) => message(fatou, { title, audience: "all", ...published(options) }),
    carousel: async () => query.carousel({ reader: await reader(), now }),
    page: async (page: PageParam = 1) => query.page({ reader: await reader(), now, page }),
  }
}
const byTitle = (cards: MessageCard[]) => Object.fromEntries(cards.map((card) => [card.title, card]))
const drawingOf = (card: MessageCard | null | undefined): Illustration => {
  if (!(card?.illustration instanceof Illustration)) throw new Error("dessin attendu")
  return card.illustration
}

test(
  "AN-10 : le carrousel, la direction, puis les enseignants, puis l'équipe, cinq au plus ; la liste, la plus récente d'abord",
  inRollback(async () => {
    const { direction, lesson, team, carousel, page } = await world()
    await direction("Devoirs communs", { ago: 5 * HOUR })
    await lesson("Fiches 1", { ago: 3 * HOUR })
    await lesson("Fiches 3", { ago: HOUR })
    await lesson("Fiches 2", { ago: 2 * HOUR })
    await team("Rentrée ancienne", { ago: 4 * HOUR })
    await team("Rentrée numérique", { ago: 30 * MINUTE })

    const { cards, anyReadable } = await carousel()
    expect(pick(cards, "title")).toEqual(["Devoirs communs", "Fiches 3", "Fiches 2", "Fiches 1", "Rentrée numérique"])
    expect(anyReadable).toBe(true)
    const newest = ["Rentrée numérique", "Fiches 3", "Fiches 2", "Fiches 1", "Rentrée ancienne", "Devoirs communs"]
    expect(pick((await page()).cards, "title")).toEqual(newest)
  }),
)

test(
  "AN-12 : une annonce masquée quitte le carrousel et reste dans la liste, marquée ; tout masquer garde anyReadable",
  inRollback(async () => {
    const { awa, troisieme, direction, lesson, team, carousel, page } = await world()
    await dismiss((await lesson("Nouvelles fiches")).id, awa.id)
    expect(await carousel()).toEqual({ cards: [], anyReadable: true })

    await team("Rentrée numérique")
    await dismiss((await direction("Devoirs communs")).id, (await student(troisieme.id)).id)
    const { cards } = await carousel()
    expect(cards.map((card) => [card.title, card.dismissed])).toEqual([
      ["Devoirs communs", false],
      ["Rentrée numérique", false],
    ])
    expect(Object.fromEntries((await page()).cards.map((card) => [card.title, card.dismissed]))).toEqual({
      "Nouvelles fiches": true,
      "Rentrée numérique": false,
      "Devoirs communs": false,
    })
  }),
)

test(
  "AN-11 : rien de lisible, aucune carte et une première page vide",
  inRollback(async () => {
    const { kouassi, lauriers, carousel, page } = await world()
    await message(kouassi, { audience: "classrooms", classrooms: [await classroom(lauriers)] })

    expect(await carousel()).toEqual({ cards: [], anyReadable: false })
    expect(await page()).toEqual({ cards: [], page: 1, pages: 1 })
  }),
)

test(
  "une carte porte son texte, sa signature, son caractère officiel, sa correction et ses fichiers",
  inRollback(async () => {
    const { direction, lesson, team, page, now } = await world()
    const fiches = await lesson("Nouvelles fiches", {
      body: "Elles sont en ligne.",
      illustration: "sheets",
      edited_at: shift(now, -MINUTE),
    })
    await file(fiches.id, "audio")
    await file((await direction("Devoirs communs")).id, "image")
    await team("Rentrée numérique")

    const cards = byTitle((await page()).cards)
    expect(cards["Nouvelles fiches"]).toEqual({
      publicId: fiches.public_id,
      title: "Nouvelles fiches",
      body: "Elles sont en ligne.",
      illustration: "sheets",
      theme: "ciel",
      authorRole: "teacher",
      gender: "male",
      lastName: "Kouassi",
      materials: [expect.objectContaining({ name: "SVT" })],
      anonymized: false,
      official: false,
      image: false,
      audio: true,
      edited: true,
      dismissed: false,
    })
    const signature = { authorRole: "school_admin", gender: "female", lastName: "Kamaté", materials: [] }
    expect(cards["Devoirs communs"]).toMatchObject({ ...signature, official: true, image: true, audio: false, edited: false })
    expect(cards["Rentrée numérique"]).toMatchObject({ authorRole: "team", official: false, image: false, audio: false })
  }),
)

test(
  "AV-07, AV-08 : le thème, et l'illustration, une clé de base ou le dessin de l'équipe",
  inRollback(async () => {
    const { fatou, lesson, team, page, carousel } = await world()
    const bus = await illustration("Bus scolaire", fatou)
    await lesson("Sortie", { theme: "mangue", illustration_id: bus.id })
    await team("Rentrée numérique", { illustration: "calendar" })

    const cards = byTitle((await page()).cards)
    expect(drawingOf(cards.Sortie)).toMatchObject({
      id: bus.id,
      publicId: bus.public_id,
      name: "Bus scolaire",
      viewBox: "0 0 64 64",
      shapes: bus.shapes,
    })
    expect(cards["Rentrée numérique"]).toMatchObject({ illustration: "calendar", theme: "ciel" })
    expect(pick((await carousel()).cards, "theme")).toEqual(["mangue", "ciel"])
  }),
)

test(
  "AV-10 : un dessin retiré reste sur les annonces en ligne qui le portent",
  inRollback(async () => {
    const { now, fatou, lesson, reader, carousel } = await world()
    const bus = await illustration("Bus scolaire", fatou, { retired_at: shift(now, -DAY) })
    const { public_id: publicId } = await lesson("Sortie", { illustration_id: bus.id })

    const card = await query.card({ reader: await reader(), now, publicId })
    expect(drawingOf(card)).toMatchObject({ isRetired: true, publicId: bus.public_id })
    expect(drawingOf((await carousel()).cards[0]).isRetired).toBe(true)
  }),
)

test(
  "ADR-0103 : les matières de l'enseignant dans l'établissement de l'annonce, dans l'ordre",
  inRollback(async () => {
    const { kouassi, lauriers, svt, lesson, page } = await world()
    const pc = await create("materials", { name: "Physique-Chimie" })
    await create("teacher_school_materials", {
      teacher_id: kouassi.id,
      school_id: lauriers.id,
      material_id: pc.id,
      created_at: shift(new Date(), -2 * DAY),
    })
    const elsewhere = await school()
    await create("teacher_schools", { teacher_id: kouassi.id, school_id: elsewhere.id, primary: false })
    await teaches(kouassi.id, elsewhere.id, [await create("materials", { name: "Philosophie" })])
    await lesson("Sortie")

    expect(pick((await page()).cards[0]?.materials ?? [], "name")).toEqual(["Physique-Chimie", svt.name])
  }),
)

test(
  "un auteur anonymisé est marqué sur la carte",
  inRollback(async () => {
    const { kouassi, lesson, page } = await world()
    await lesson("Nouvelles fiches")
    await update("users", kouassi.id, { anonymized_at: new Date() })

    expect((await page()).cards).toMatchObject([{ anonymized: true }])
  }),
)

test(
  "la liste : vingt par page ; une page hors bornes donne la plus proche",
  inRollback(async () => {
    const { team, page } = await world()
    for (let index = 0; index < 21; index++) await team(`Annonce ${index}`, { ago: (index + 1) * MINUTE })

    const first = await page()
    expect([first.cards.length, first.page, first.pages, first.cards[0]?.title]).toEqual([20, 1, 2, "Annonce 0"])
    const second = await page(2)
    expect([pick(second.cards, "title"), second.page]).toEqual([["Annonce 20"], 2])
    for (const [asked, given] of [
      ["9", 2],
      ["abc", 1],
      [null, 1],
    ] as const)
      expect((await page(asked)).page).toBe(given)
  }),
)

test(
  "card : la carte lisible avec sa marque ; null pour qui ne la lit pas",
  inRollback(async () => {
    const { now, awa, lesson, reader } = await world()
    const { id, public_id: publicId } = await lesson("Nouvelles fiches")
    await dismiss(id, awa.id)

    expect(await query.card({ reader: await reader(), now, publicId })).toMatchObject({ title: "Nouvelles fiches", dismissed: true })
    expect(await query.card({ reader: await reader(await student()), now, publicId })).toBeNull()
  }),
)

test(
  "cards : toute sélection d'annonces, dans son ordre, sans marque quand le lecteur n'est pas donné",
  inRollback(async () => {
    const { awa, fatou, team, direction } = await world()
    const bus = await illustration("Bus scolaire", fatou)
    const older = await team("Ancienne", { ago: 2 * HOUR })
    const newer = await direction("Sortie", { theme: "nuit", illustration_id: bus.id })
    await dismiss(older.id, awa.id)

    const scope = ReadableMessages.messages().where("messages.id", "in", [older.id, newer.id]).orderBy("messages.published_at")
    const cards = await query.cards(scope)
    expect(cards).toMatchObject([
      { title: "Ancienne", dismissed: false },
      { title: "Sortie", dismissed: false, theme: "nuit" },
    ])
    expect(drawingOf(cards[1]).name).toBe("Bus scolaire")
  }),
)

test(
  "ADR-0067 : le carrousel et la liste coûtent autant de requêtes pour une annonce que pour huit",
  inRollback(async () => {
    const { now, awa, fatou, lesson, team, reader, page } = await world()
    const drawings = [await illustration("Dessin 0", fatou), await illustration("Dessin 1", fatou), await illustration("Dessin 2", fatou)]
    const build = async (count: number) => {
      for (let index = 0; index < count; index++) {
        const row =
          index % 2 === 1
            ? await team(`Équipe ${index}`)
            : await lesson(`Fiches ${index}`, { illustration_id: drawings[index % 3]?.id ?? null })
        await file(row.id, "audio")
        if (index === 2) await dismiss(row.id, awa.id)
      }
    }
    const input = { reader: await reader(), now }
    const costs = async () => [
      (await queriesOf(() => query.carousel(input))).statements.length,
      (await queriesOf(() => query.page({ ...input, page: 1 }))).statements.length,
    ]
    await build(1)
    const small = await costs()
    await build(7)

    expect((await page()).cards).toHaveLength(8)
    expect(await costs()).toEqual(small)
    expect(Math.max(...small)).toBeLessThanOrEqual(5)
  }),
)
