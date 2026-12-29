import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { DirectionLevelModel } from "#contracts/school-admin/levels.ts"
import routes from "#server/api/school-admin/levels.routes.ts"
import {
  assignment,
  classroom,
  countQueries,
  create,
  daysAgo,
  handIn,
  level,
  medal,
  school,
  student,
  teacher,
  update,
} from "../../../school/queries/support.ts"
import { testApp, visitor, withDatabase } from "../../../support/index.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)

const PATH = "/api/school-admin/levels/3eme"
type Work = { assignments?: number; scores?: number[]; medals?: string[] }

async function setup() {
  const here = await school({ name: "Collège Moderne de Bouaké" })
  const third = await level("3ème", 4)
  const by = await teacher({ school: here })
  const room = (name: string, attributes: Parameters<typeof classroom>[0] = {}) =>
    classroom({ school_id: here.id, level_id: third.id, name, ...attributes })
  /** Des élèves et des devoirs ; les premiers élèves rendent le premier devoir, un par note. */
  const filled = async (
    name: string,
    students: number,
    { assignments = 0, scores = [], medals = [] }: Work = {},
    attributes: Parameters<typeof classroom>[0] = {},
  ) => {
    const klass = await room(name, attributes)
    const given = []
    for (let index = 0; index < assignments; index++) given.push(await assignment(klass, { assigned_by_id: by.id }))
    for (let index = 0; index < students; index++) {
      const one = await student({ classroom: klass })
      const [score, first] = [scores[index], given[0]]
      if (score === undefined || !first) continue
      const copy = await handIn(one, first, score)
      const won = medals[index]
      if (won) await medal(copy, won)
    }
    return klass
  }
  // Un seul chef par établissement : l'adjoint, qui a les mêmes gestes, peut se lire plusieurs fois.
  const read = async (path = PATH, position: Parameters<typeof direction>[1] = "deputy") =>
    (await (await direction(here, position)).get<DirectionLevelModel>(path)).json
  return { here, third, room, filled, read }
}
const names = ({ classrooms }: DirectionLevelModel) => classrooms.map(({ name }) => name)

it(
  "AD-12 : la direction rattachée seulement",
  inRollback(async () => {
    const { filled } = await setup()
    await filled("3ème 1", 1)
    await expectOwnSchoolOnly(`GET ${PATH}`)
    expect((await visitor().get(PATH)).status).toBe(401)
  }),
)

it(
  "AD-11 : niveau inconnu, ou sans classe de l'établissement cette année : 404",
  inRollback(async () => {
    const { here, room } = await setup()
    const final = await level("Tle", 7)
    await room("Tle D 2", { level_id: final.id, school_year: "2020-2021" })
    await room("Tle D 3", { level_id: final.id, school_id: (await school()).id })
    const admin = await direction(here)
    for (const slug of ["7eme", "tle", "3eme"]) expect((await admin.get(`/api/school-admin/levels/${slug}`)).status, slug).toBe(404)
  }),
)

it(
  "AD-09 : les classes par nom, avec élèves, devoirs, copies et médailles ; rien d'interne",
  inRollback(async () => {
    const { filled, read } = await setup()
    const third = await filled("3ème 3", 2)
    const medals = ["bronze", "bronze", "silver", "gold", "gold"]
    const first = await filled("3ème 1", 6, { assignments: 1, scores: [60, 70, 80, 90, 100], medals })
    const second = await filled("3ème 2", 3, { assignments: 2, scores: [40, 50], medals: ["bronze"] })
    const shown = { teachersCount: 0, archived: false }
    expect(await read()).toEqual({
      name: "3ème",
      slug: "3eme",
      activeCount: 3,
      studentsCount: 11,
      teachersCount: 0,
      olderArchivesCount: 0,
      archivesShown: false,
      manageable: true,
      rankNote: null,
      classrooms: [
        {
          publicId: first.public_id,
          name: "3ème 1",
          studentsCount: 6,
          assignmentsCount: 1,
          submittedCount: 5,
          medals: { bronze: 2, silver: 1, gold: 2 },
          ...shown,
        },
        {
          publicId: second.public_id,
          name: "3ème 2",
          studentsCount: 3,
          assignmentsCount: 2,
          submittedCount: 2,
          medals: { bronze: 1 },
          ...shown,
        },
        { publicId: third.public_id, name: "3ème 3", studentsCount: 2, assignmentsCount: 0, submittedCount: 0, medals: {}, ...shown },
      ],
    })
  }),
)

it(
  "AD-10 : ni autre établissement, ni année passée, ni longtemps archivée, et rien ne les compte",
  inRollback(async () => {
    const { filled, read } = await setup()
    await filled("3ème 1", 2)
    await filled("3ème 8", 4, {}, { status: "archived", archived_at: daysAgo(8) })
    await filled("3ème 9", 4, {}, { school_year: "2020-2021" })
    await filled("3ème 7", 4, {}, { school_id: (await school()).id })
    const model = await read()
    expect(names(model)).toEqual(["3ème 1"])
    expect([model.activeCount, model.studentsCount]).toEqual([1, 2])
  }),
)

it(
  "AD-22 : sans élève ou sans devoir, la classe reste, sans copie",
  inRollback(async () => {
    const { filled, read } = await setup()
    await filled("3ème 1", 0, { assignments: 1 })
    await filled("3ème 2", 3)
    const model = await read()
    expect(model.classrooms).toMatchObject([
      { studentsCount: 0, assignmentsCount: 1, submittedCount: 0 },
      { studentsCount: 3, assignmentsCount: 0, submittedCount: 0 },
    ])
    expect(model.studentsCount).toBe(3)
  }),
)

it(
  "un nombre fixe de requêtes, quel que soit le nombre de classes",
  inRollback(async () => {
    const { here, filled } = await setup()
    await filled("3ème 1", 2, { assignments: 1, scores: [70] })
    const admin = await direction(here)
    const read = async () => expect((await admin.get<DirectionLevelModel>(PATH)).status).toBe(200)
    await read()
    const one = await countQueries(read)
    await filled("3ème 2", 3, { assignments: 2, scores: [70, 80] })
    await filled("3ème 3", 1)
    expect(await countQueries(read)).toBe(one)
    expect(one).toBeGreaterThan(0)
  }),
)

it(
  "l'effectif des confirmations : élèves et enseignants de la classe, du niveau",
  inRollback(async () => {
    const { here, filled, read } = await setup()
    const klass = await filled("3ème 1", 3)
    await filled("3ème 2", 0)
    await create("teacher_classrooms", { classroom_id: klass.id, teacher_id: (await teacher({ school: here })).id })
    const model = await read()
    expect(model).toMatchObject({ activeCount: 2, studentsCount: 3, teachersCount: 1 })
    expect(model.classrooms[0]).toMatchObject({ studentsCount: 3, teachersCount: 1 })
  }),
)

it(
  "archivée depuis 3 jours : la dernière, hors des totaux ; depuis 8 jours : derrière « Afficher les archives »",
  inRollback(async () => {
    const { filled, read } = await setup()
    await filled("3ème 5", 3)
    const recent = await filled("3ème 2", 1, {}, { status: "archived", archived_at: daysAgo(3) })
    const model = await read()
    expect([names(model), model.olderArchivesCount]).toEqual([["3ème 5", "3ème 2"], 0])
    expect(model.classrooms[1]).toEqual({
      publicId: recent.public_id,
      name: "3ème 2",
      studentsCount: 1,
      teachersCount: 0,
      archived: true,
    })
    expect([model.activeCount, model.studentsCount]).toEqual([1, 3])

    await filled("3ème 3", 0, {}, { status: "archived", archived_at: daysAgo(8) })
    const folded = await read()
    expect([names(folded), folded.olderArchivesCount, folded.archivesShown]).toEqual([["3ème 5", "3ème 2"], 1, false])
    const unfolded = await read(`${PATH}?archives=1`)
    expect(names(unfolded)).toContain("3ème 3")
    expect([unfolded.olderArchivesCount, unfolded.archivesShown]).toEqual([1, true])
  }),
)

it(
  "toutes archivées depuis longtemps : une page vide qui offre les archives",
  inRollback(async () => {
    const { filled, read } = await setup()
    await filled("3ème 1", 1, {}, { status: "archived", archived_at: daysAgo(9) })
    expect(await read()).toMatchObject({ classrooms: [], activeCount: 0, olderArchivesCount: 1, archivesShown: false })
  }),
)

it(
  "un établissement inactif se lit, sans geste et sans note : la fonction n'y est pour rien",
  inRollback(async () => {
    const { here, filled, read } = await setup()
    await update("schools", here.id, { status: "inactive" })
    await filled("3ème 1", 1)
    await filled("3ème 2", 0, {}, { status: "archived", archived_at: daysAgo(1) })
    const model = await read()
    expect(names(model)).toEqual(["3ème 1", "3ème 2"])
    expect([model.manageable, model.rankNote]).toEqual([false, null])
  }),
)

it(
  "ED-33 : la vie scolaire lit pourquoi elle n'a pas les gestes ; sans classe à l'écran, pas de note",
  inRollback(async () => {
    const { room, read } = await setup()
    const old = await room("3ème 1", { status: "archived", archived_at: daysAgo(9) })
    expect(await read(PATH, "secretary")).toMatchObject({ classrooms: [], manageable: false, rankNote: null })
    await update("classrooms", old.id, { status: "active", archived_at: null })
    const note = (position: string) => `Votre fonction (${position}) ne permet pas ces gestes`
    expect(await read(PATH, "secretary")).toMatchObject({ manageable: false, rankNote: expect.stringContaining(note("Secrétaire")) })
    expect(await read(PATH, "educator")).toMatchObject({ manageable: false, rankNote: expect.stringContaining(note("Éducateur")) })
    expect(await read(PATH, "deputy")).toMatchObject({ manageable: true, rankNote: null })
  }),
)
