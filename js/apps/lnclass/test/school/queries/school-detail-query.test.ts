import { create } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { SchoolDetailQuery } from "#server/infrastructure/school/queries/school-detail-query.ts"
import * as support from "./support.ts"
import {
  attach,
  countQueries,
  database,
  daysAgo,
  drena,
  type Id,
  inRollback,
  join,
  level,
  material,
  school,
  series,
  student,
  teacher,
  update,
  YEAR,
} from "./support.ts"

database()

const NOW = new Date("2026-10-10T12:00:00Z")
const detail = (publicId: string) => new SchoolDetailQuery().call({ publicId, schoolYear: YEAR })

async function setup() {
  const here = await school({
    drena_id: (await drena("Abidjan 1")).id,
    name: "Lycée Classique d'Abidjan",
    sigle: "LCA",
    school_code: "k7m4qz",
  })
  const sixth = await level("6ème", 1, { cycle: "first" })
  const open = (name: string, attributes: Parameters<typeof support.classroom>[0] = {}) =>
    support.classroom({ school_id: here.id, level_id: sixth.id, name, school_year: YEAR, ...attributes })
  const archived = (name: string, days: number) => open(name, { status: "archived", archived_at: daysAgo(days, NOW) })
  const read = async () => {
    const found = await detail(here.public_id)
    if (!found) throw new Error("établissement introuvable")
    return found
  }
  const archival = (archives = false) => new SchoolDetailQuery().call({ publicId: here.public_id, schoolYear: YEAR, archives, now: NOW })
  return { here, sixth, final: await level("Tle", 7), open, archived, read, archival }
}
const refer = (referrer: Id, referee: Id, at: Id) =>
  create("referrals", { referrer_id: referrer.id, referee_id: referee.id, school_id: at.id, source: "link" })
const names = (rows: { name: string }[] = []) => rows.map(({ name }) => name)

describe("SchoolDetailQuery", () => {
  it(
    "l'en-tête : DRENA, code, code national, jeton de l'équipe ; sans classe ni enseignant, listes vides",
    inRollback(async () => {
      const { here, read } = await setup()
      const header = {
        publicId: here.public_id,
        name: "Lycée Classique d'Abidjan",
        sigle: "LCA",
        drenaName: "Abidjan 1",
        schoolType: "public",
        cycle: "both",
        status: "active",
        schoolCode: "k7m4qz",
        schoolYear: YEAR,
        levels: [],
        teachers: [],
        nationalCode: null,
        teamInviteToken: here.team_invite_token,
        archivesShown: false,
        schoolCodeRotatedAt: null,
        classroomsCount: 0,
      }
      expect(await read()).toEqual(header)
      await update("schools", here.id, { national_code: "012345", school_code_rotated_at: NOW })
      expect(await read()).toEqual({ ...header, nationalCode: "012345", schoolCodeRotatedAt: NOW })
    }),
  )

  it(
    "les classes de l'année par niveau, dans l'ordre du référentiel, avec lien, effectif et enseignants",
    inRollback(async () => {
      const { here, sixth, final, open, read } = await setup()
      const d = { level_id: final.id, series_id: (await series("D")).id }
      const tleD10 = await open("Tle D 10", d)
      await open("Tle D 2", d)
      await open("Tle A1 1", { level_id: final.id, series_id: (await series("A1")).id, status: "archived", archived_at: new Date() })
      await open("Tle A1 9", { level_id: final.id, series_id: null })
      const sixthOne = await open("6ème 1")
      await open("6ème 1", { school_year: "2025-2026" })
      await support.classroom({ level_id: sixth.id, name: "6ème 2", school_year: YEAR })
      for (const _ of [1, 2]) await student({ classroom: tleD10 })
      await student({ classroom: tleD10, leftAt: daysAgo(1) })
      await teacher({ school: here, first_name: "Awa", last_name: "Koné", classrooms: [tleD10, sixthOne] })
      await teacher({ school: here, first_name: "Yao", last_name: "Brou", classrooms: [tleD10] })

      const { levels, classroomsCount } = await read()
      expect(names(levels)).toEqual(["6ème", "Tle"])
      expect(names(levels[0]?.classrooms)).toEqual(["6ème 1"])
      // Sans série d'abord, puis par série, puis par numéro (2 avant 10).
      expect(names(levels[1]?.classrooms)).toEqual(["Tle A1 9", "Tle D 2", "Tle D 10"])
      expect(names(levels[1]?.archived)).toEqual(["Tle A1 1"])
      expect(levels[1]?.classrooms[2]).toEqual({
        publicId: tleD10.public_id,
        name: "Tle D 10",
        linkToken: tleD10.link_token,
        studentsCount: 2,
        teacherNames: ["Yao Brou", "Awa Koné"],
        status: "active",
      })
      expect(levels[1]?.classrooms[1]).toMatchObject({ studentsCount: 0, teacherNames: [], status: "active" })
      expect(classroomsCount).toBe(4)
    }),
  )

  it(
    "archivée il y a 3 jours, visible en fin de niveau ; il y a 8 jours, masquée et comptée à part ; toutes sur demande",
    inRollback(async () => {
      const { open, archived, archival } = await setup()
      await open("6ème 2")
      await archived("6ème 1", 3)
      await archived("6ème 3", 8)
      const seen = await archival()
      expect(seen?.archivesShown).toBe(false)
      expect(seen?.levels.map((row) => [names(row.classrooms), names(row.archived), row.hiddenCount])).toEqual([
        [["6ème 2"], ["6ème 1"], 1],
      ])
      expect(seen?.levels[0]?.archived[0]?.status).toBe("archived")
      const all = await archival(true)
      expect(all?.archivesShown).toBe(true)
      expect(all?.levels.map((row) => [names(row.archived), row.hiddenCount])).toEqual([[["6ème 1", "6ème 3"], 0]])
    }),
  )

  it(
    "les compteurs du niveau et de l'établissement ne comptent que les classes actives",
    inRollback(async () => {
      const { here, open, archived, archival } = await setup()
      const first = await open("6ème 1")
      const second = await archived("6ème 2", 1)
      for (const classroom of [first, first, second]) await student({ classroom })
      await teacher({ school: here, classrooms: [first, second] })
      await teacher({ school: here, classrooms: [second] })
      const seen = await archival()
      expect(seen).toMatchObject({ classroomsCount: 1, levels: [{ slug: "6eme", studentsCount: 2, teachersCount: 1 }] })
      expect(seen?.levels[0]?.archived).toMatchObject([{ name: "6ème 2", studentsCount: 1 }])
    }),
  )

  it(
    "un niveau aux seules archivées masquées reste listé, sans classe active",
    inRollback(async () => {
      const { archived, archival } = await setup()
      await archived("6ème 1", 9)
      expect((await archival())?.levels).toMatchObject([{ classrooms: [], archived: [], hiddenCount: 1, studentsCount: 0 }])
    }),
  )

  it(
    "les enseignants, l'école principale d'abord, avec leur matière ici",
    inRollback(async () => {
      const { here, read } = await setup()
      await teacher({ school: here, first_name: "Awa", last_name: "Koné", materials: [await material("SVT")] })
      await attach(await teacher({ first_name: "Yao", last_name: "Brou" }), here, { materials: [await material("Français")] })
      await teacher()
      expect((await read()).teachers.map((row) => [row.name, names(row.materials), row.primary])).toEqual([
        ["Awa Koné", ["SVT"], true],
        ["Yao Brou", ["Français"], false],
      ])
    }),
  )

  it(
    "chaque enseignant porte sa voie d'arrivée, et le nom de son parrain non anonymisé",
    inRollback(async () => {
      const { here, read } = await setup()
      const arrived = (name: string, joinedVia: string, attributes: { anonymized_at?: Date } = {}) => {
        const [first_name = "", last_name = ""] = name.split(" ")
        return teacher({ school: here, first_name, last_name, joinedVia, ...attributes })
      }
      const awa = await arrived("Awa Koné", "colleague")
      await refer(awa, await arrived("Yao Brou", "colleague"), here)
      const gone = await arrived("Ama Diallo", "standard", { anonymized_at: daysAgo(1) })
      await refer(gone, await arrived("Ali Bamba", "colleague"), here)
      await arrived("Eva Coulibaly", "direction")
      await arrived("Ida Touré", "team")
      await arrived("Léa Yao", "code")
      expect((await read()).teachers.map((row) => [row.name, row.joinedVia, row.referrerName])).toEqual([
        ["Ali Bamba", "colleague", null],
        ["Yao Brou", "colleague", "Koné Awa"],
        ["Eva Coulibaly", "direction", null],
        ["Ama Diallo", "standard", null],
        ["Awa Koné", "colleague", null],
        ["Ida Touré", "team", null],
        ["Léa Yao", "code", null],
      ])
    }),
  )

  it(
    "le parrain n'est nommé que sur la fiche de l'établissement du parrainage",
    inRollback(async () => {
      const { here, read } = await setup()
      const other = await school()
      const awa = await teacher({ school: other, first_name: "Awa", last_name: "Koné" })
      const yao = await teacher({ school: other, first_name: "Yao", last_name: "Brou", joinedVia: "colleague" })
      await refer(awa, yao, other)
      await attach(yao, here)
      const seen = (rows: { name: string; joinedVia: string | null; referrerName: string | null }[] = []) =>
        rows.map((row) => [row.name, row.joinedVia, row.referrerName])
      expect(seen((await read()).teachers)).toEqual([["Yao Brou", "colleague", null]])
      expect(seen((await detail(other.public_id))?.teachers)).toContainEqual(["Yao Brou", "colleague", "Koné Awa"])
    }),
  )

  it(
    "un nombre fixe de lectures, quel que soit le nombre d'enseignants, et aucune écriture",
    inRollback(async () => {
      const { here, archived, read } = await setup()
      await archived("6ème 1", 9)
      const baseline = await countQueries(read)
      for (const _ of [1, 2, 3]) await refer(await teacher({ school: here }), await teacher({ school: here }), here)
      const statements = await support.statementsOf(read)
      expect(statements).toHaveLength(baseline)
      expect(baseline).toBeLessThanOrEqual(5)
      expect(statements.filter((sql) => /^\s*(insert|update|delete)/i.test(sql))).toEqual([])
      expect((await read()).teachers).toHaveLength(6)
    }),
  )

  it(
    "un établissement inconnu : null ; l'année par défaut est l'année en cours",
    inRollback(async () => {
      const { here, open } = await setup()
      expect([await detail("new"), await detail("sch-inconnue")]).toEqual([null, null])
      await open("6ème 3", { school_year: support.currentYear() })
      const seen = await new SchoolDetailQuery().call({ publicId: here.public_id })
      expect(seen?.levels.map((row) => names(row.classrooms))).toEqual([["6ème 3"]])
    }),
  )

  it(
    "un élève de deux classes du niveau compte une fois dans l'effectif du niveau",
    inRollback(async () => {
      const { open, read } = await setup()
      const [first, second] = [await open("6ème 1"), await open("6ème 2")]
      await join(await student({ classroom: first }), second, { primary: false })
      await student({ classroom: second })
      const [row] = (await read()).levels
      expect([row?.classrooms.map(({ studentsCount }) => studentsCount), row?.studentsCount]).toEqual([[1, 2], 2])
    }),
  )
})
