import { create, inRollback } from "@lnclass/db/testing"
import { Illustration } from "@lnclass/domain/communication/entities/illustration"
import type { Message } from "@lnclass/domain/communication/entities/message"
import { expect, test } from "vitest"
import { AuthoredMessagesQuery } from "#server/infrastructure/communication/queries/authored-messages-query.ts"
import { MessageRepository } from "#server/infrastructure/communication/repositories/message-repository.ts"
import { rows } from "../repositories/support.ts"
import {
  at,
  classroom,
  DAY,
  database,
  file,
  HOUR,
  illustration,
  type MessageRow,
  MINUTE,
  message,
  pick,
  queriesOf,
  school,
  schoolAdmin,
  shift,
  teacher,
  teamMember,
  type User,
} from "./support.ts"

database()
const NOW = at(10, 4, 12)
const query = new AuthoredMessagesQuery()

async function world() {
  const lauriers = await school({ name: "Collège Les Lauriers" })
  return { lauriers, kamate: await schoolAdmin(lauriers, { last_name: "Kamaté" }) }
}
const listed = async (author: User) => (await query.page({ authorId: author.id, page: 1, now: NOW })).rows
const byTitle = async (author: User) => Object.fromEntries((await listed(author)).map((row) => [row.title, row]))
const departing = async (author: User) => pick(await query.departing({ authorId: author.id, now: NOW }), "title")

test(
  "AN-08 : l'état, la date montrée, le dernier jour ; « Terminée » se déduit de la fin sans être stockée",
  inRollback(async () => {
    const { kamate } = await world()
    await message(kamate, { title: "Brouillon", status: "draft", published_at: null })
    await message(kamate, { title: "Programmée", status: "scheduled", published_at: at(10, 5, 10) })
    await message(kamate, { title: "Publiée", published_at: at(10, 3, 8), ends_at: at(11, 2) })
    await message(kamate, { title: "Archivée", status: "archived", updated_at: at(10, 4, 9) })
    await message(kamate, { title: "Retirée", status: "withdrawn", withdrawn_at: at(10, 4, 8) })
    await message(kamate, { title: "Rentrée", published_at: at(9, 1, 8), ends_at: at(10, 1) })
    await message(kamate, { title: "Pile à l'heure", published_at: at(9, 10, 8), ends_at: NOW })

    const found = (await listed(kamate)).map((row) => [row.title, [row.status, row.at, row.lastDay, row.isManageable]])
    expect(Object.fromEntries(found)).toEqual({
      Brouillon: ["draft", null, null, true],
      Programmée: ["scheduled", at(10, 5, 10), null, true],
      Publiée: ["published", at(10, 3, 8), "2026-11-01", true],
      Archivée: ["archived", at(10, 4, 9), null, false],
      Retirée: ["withdrawn", at(10, 4, 8), null, false],
      Rentrée: ["ended", at(10, 1), null, false],
      "Pile à l'heure": ["ended", NOW, null, false],
    })
    expect((await rows("messages")).find((row) => row.title === "Rentrée")?.status).toBe("published")
  }),
)

test(
  "les destinataires : le pays ou l'établissement avec l'audience, ou les classes par nom",
  inRollback(async () => {
    const { lauriers } = await world()
    const team = await teamMember()
    const kone = await teacher({ school: lauriers })
    const classrooms = []
    for (const name of ["3ème C", "3ème B", "6ème 10", "6ème 2"]) classrooms.push(await classroom(lauriers, { name }))
    await message(team, { title: "Nationale", audience: "all" })
    await message(team, { title: "Lauriers", audience: "teachers", school_id: lauriers.id })
    await message(kone, { title: "Fiches", audience: "classrooms", classrooms })

    const found = await byTitle(team)
    expect(found.Nationale).toMatchObject({ audience: "all", schoolName: null, classroomNames: [] })
    expect(found.Lauriers).toMatchObject({ audience: "teachers", schoolName: "Collège Les Lauriers" })
    expect((await byTitle(kone)).Fiches?.classroomNames).toEqual(["3ème B", "3ème C", "6ème 2", "6ème 10"])
  }),
)

test(
  "la ligne dit si l'annonce a une image et garde son illustration, son thème et sa demande de notification",
  inRollback(async () => {
    const { kamate } = await world()
    const row = await message(kamate, { title: "Avec image", illustration: "exam", theme: "mangue", push_requested: true })
    await message(kamate, { title: "Sans image", illustration: "holidays" })
    await file(row.id, "image")
    await file(row.id, "audio")

    const found = await byTitle(kamate)
    expect(found["Avec image"]).toMatchObject({
      publicId: row.public_id,
      image: true,
      illustration: "exam",
      theme: "mangue",
      pushRequested: true,
    })
    expect(found["Sans image"]).toMatchObject({ image: false, illustration: "holidays", theme: "ciel", pushRequested: false })
  }),
)

test(
  "AV-08, AV-10 : une ligne porte le dessin de l'équipe, retiré ou non",
  inRollback(async () => {
    const { kamate } = await world()
    const bus = await illustration("Bus scolaire", kamate)
    const retired = await illustration("Ancien", kamate, { retired_at: at(10, 3) })
    await message(kamate, { title: "Bus", illustration_id: bus.id })
    await message(kamate, { title: "Ancien", illustration_id: retired.id })

    const found = await byTitle(kamate)
    expect(found.Bus?.illustration).toBeInstanceOf(Illustration)
    expect(found.Bus?.illustration).toMatchObject({ publicId: bus.public_id, isRetired: false })
    expect(found.Ancien?.illustration).toMatchObject({ publicId: retired.public_id, isRetired: true })
  }),
)

test(
  "seules les annonces de leur auteur, la plus récente d'abord ; 20 par page, une page hors bornes donne la plus proche",
  inRollback(async () => {
    const { lauriers, kamate } = await world()
    for (let index = 20; index >= 0; index--) await message(kamate, { title: `Annonce ${index}`, created_at: shift(NOW, -index * MINUTE) })
    await message(await schoolAdmin(lauriers), { title: "D'un collègue" })

    const first = await query.page({ authorId: kamate.id, page: "1", now: NOW })
    expect([first.rows.length, first.page, first.pages, first.rows[0]?.title]).toEqual([20, 1, 2, "Annonce 0"])
    const last = await query.page({ authorId: kamate.id, page: "9", now: NOW })
    expect([pick(last.rows, "title"), last.page]).toEqual([["Annonce 20"], 2])
    expect(await query.page({ authorId: (await teamMember()).id, page: ["x"], now: NOW })).toEqual({ rows: [], page: 1, pages: 1 })
  }),
)

test(
  "autant de requêtes quel que soit le nombre d'annonces, de classes et de dessins",
  inRollback(async () => {
    const { lauriers, kamate } = await world()
    const kone = await teacher({ school: lauriers })
    const classrooms = [await classroom(lauriers), await classroom(lauriers), await classroom(lauriers)]
    const cost = async () => (await queriesOf(() => listed(kone))).statements.length
    const columns = { audience: "classrooms", classrooms }
    await message(kone, { ...columns, classrooms: classrooms.slice(0, 1), illustration_id: (await illustration("Premier", kamate)).id })
    expect(await cost()).toBe(4)

    for (let index = 0; index < 6; index++)
      await message(kone, index % 2 ? columns : { ...columns, illustration_id: (await illustration(`Dessin ${index}`, kamate)).id })
    expect(await cost()).toBe(4)
  }),
)

test(
  "les classes que l'enseignant peut viser : actives, de son établissement, où il enseigne, par niveau puis par nom",
  inRollback(async () => {
    const { lauriers } = await world()
    const sixth = (await create("levels", { position: 1001 })).id
    const third = (await create("levels", { position: 1004 })).id
    const troisieme = await classroom(lauriers, { level_id: third, name: "3ème B" })
    const sixieme10 = await classroom(lauriers, { level_id: sixth, name: "6ème 10" })
    const sixieme2 = await classroom(lauriers, { level_id: sixth, name: "6ème 2" })
    const archived = await classroom(lauriers, { level_id: sixth, status: "archived" })
    await classroom(lauriers, { level_id: sixth, name: "6ème 1" })
    const kone = await teacher({ school: lauriers, classrooms: [troisieme, sixieme10, sixieme2, archived, await classroom()] })

    expect(await query.classroomChoices({ teacherId: kone.id, schoolId: lauriers.id })).toEqual([
      ["6ème 2", sixieme2.public_id],
      ["6ème 10", sixieme10.public_id],
      ["3ème B", troisieme.public_id],
    ])
  }),
)

test(
  "l'établissement d'un formulaire, par publicId ou par id ; rien pour un inconnu",
  inRollback(async () => {
    const { lauriers } = await world()
    const found = { publicId: lauriers.public_id, name: "Collège Les Lauriers" }

    expect(await query.school({ publicId: lauriers.public_id })).toEqual(found)
    expect(await query.school({ id: lauriers.id })).toEqual(found)
    expect(await query.school({ publicId: "inconnu" })).toBeNull()
    expect(await query.school({ id: null })).toBeNull()
  }),
)

test(
  "ce que montre le formulaire : établissement, classes et dessin par publicId, fichiers",
  inRollback(async () => {
    const { lauriers, kamate } = await world()
    const classrooms = [await classroom(lauriers), await classroom(lauriers)]
    const edited = async ({ public_id: publicId }: MessageRow) =>
      query.edited((await new MessageRepository().findByPublicId({ publicId })) as Message)
    const targeted = await message(await teacher({ school: lauriers }), { audience: "classrooms", classrooms })
    await file(targeted.id, "audio")
    const bus = await illustration("Bus scolaire", kamate)

    const found = await edited(targeted)
    expect({ ...found, classroomPublicIds: found.classroomPublicIds.sort() }).toEqual({
      schoolPublicId: lauriers.public_id,
      classroomPublicIds: pick(classrooms, "public_id").sort(),
      image: false,
      audio: true,
      illustrationPublicId: null,
    })
    expect(await edited(await message(kamate, { audience: "all" }))).toEqual({
      schoolPublicId: null,
      classroomPublicIds: [],
      image: false,
      audio: false,
      illustrationPublicId: null,
    })
    expect((await edited(await message(kamate, { illustration_id: bus.id }))).illustrationPublicId).toBe(bus.public_id)
  }),
)

test(
  "AV-06 : ce qu'une parution archiverait, la plus ancienne d'abord ; toutes au-delà de deux en ligne",
  inRollback(async () => {
    const { kamate } = await world()
    await message(kamate, { title: "Sortie au musée", published_at: at(10, 4, 8) })
    const oldest = await message(kamate, { title: "Réunion parents", published_at: at(10, 1, 8) })
    expect(await departing(kamate)).toEqual([])

    await message(kamate, { title: "Fiches chapitre 3", published_at: at(10, 3, 8) })
    expect(await query.departing({ authorId: kamate.id, now: NOW })).toEqual([{ publicId: oldest.public_id, title: "Réunion parents" }])

    await message(kamate, { title: "Cantine", published_at: at(10, 2, 8) })
    await message(kamate, { title: "Chorale", published_at: at(10, 4, 8) })
    expect(await departing(kamate)).toEqual(["Réunion parents", "Cantine", "Fiches chapitre 3"])
  }),
)

test(
  "AV-04, AV-06 : seules comptent les annonces en ligne de l'auteur",
  inRollback(async () => {
    const { lauriers, kamate } = await world()
    for (const day of [1, 3]) await message(kamate, { published_at: at(10, day, 8) })
    await message(kamate, { status: "draft", published_at: null })
    await message(kamate, { status: "scheduled", published_at: at(10, 5, 8) })
    await message(kamate, { status: "archived", published_at: at(10, 2) })
    await message(kamate, { status: "withdrawn", published_at: at(10, 2) })
    await message(kamate, { published_at: at(9, 1, 8), ends_at: NOW })
    for (let index = 0; index < 3; index++) await message(await schoolAdmin(lauriers), { published_at: at(9, 20, 8) })

    expect(await departing(kamate)).toEqual([])
  }),
)

test(
  "ADR-0094 : la page et les départs d'un enseignant se lisent dans l'établissement donné, jamais dans l'autre",
  inRollback(async () => {
    const [abobo, saintMichel] = [await school(), await school()]
    const [a1, b1] = [await classroom(abobo), await classroom(saintMichel)]
    const kone = await teacher({ school: abobo, classrooms: [a1, b1] })
    await create("teacher_schools", { teacher_id: kone.id, school_id: saintMichel.id, primary: false })
    for (const day of [1, 2, 3])
      await message(kone, { title: `B ${day}`, audience: "classrooms", classrooms: [b1], published_at: at(10, day, 8) })
    await message(kone, { title: "A 1", audience: "classrooms", classrooms: [a1], published_at: at(10, 1, 8) })
    const input = { authorId: kone.id, now: NOW }

    expect(pick((await query.page({ ...input, page: 1, schoolId: abobo.id })).rows, "title")).toEqual(["A 1"])
    expect(await query.departing({ ...input, schoolId: abobo.id })).toEqual([])
    expect(pick(await query.departing({ ...input, schoolId: saintMichel.id }), "title")).toEqual(["B 1"])
  }),
)

test(
  "AV-06 : les départs se lisent en une requête, sans verrou",
  inRollback(async () => {
    const { kamate } = await world()
    for (const ago of [DAY, 2 * DAY, HOUR]) await message(kamate, { published_at: shift(NOW, -ago) })

    const { statements } = await queriesOf(() => departing(kamate))
    expect(statements).toHaveLength(1)
    expect(statements[0]).not.toMatch(/for (no key )?update|for (key )?share/i)
  }),
)
