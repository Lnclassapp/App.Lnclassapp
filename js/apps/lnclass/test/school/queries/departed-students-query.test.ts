import { create } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { DepartedStudentsQuery } from "#server/infrastructure/school/queries/departed-students-query.ts"
import {
  assignment,
  classroom,
  countQueries,
  database,
  daysAgo,
  done,
  handIn,
  inRollback,
  join,
  level,
  medal,
  remediation,
  school,
  session,
  student,
} from "./support.ts"

database()

const YEAR_AGO = daysAgo(365)

async function setup() {
  const here = await school({ name: "Lycée Moderne de Bouaké" })
  const troisieme = await level("3ème")
  const past = { school_id: here.id, status: "archived", school_year: "2025-2026" }
  return {
    here,
    other: await school({ name: "Collège Voltaire" }),
    troisieme,
    past,
    lastYear: await classroom({ ...past, name: "3ème 4", level_id: troisieme.id }),
    thisYear: await classroom({ school_id: here.id, name: "2nde C 1", school_year: "2026-2027" }),
    overview: (search = "", limit = DepartedStudentsQuery.LIMIT) =>
      new DepartedStudentsQuery({ limit }).call({ schoolId: here.id, search, today: "2026-10-02" }),
  }
}
type Setup = Awaited<ReturnType<typeof setup>>
/** Un élève passé par la classe, rejointe il y a un an. */
const former = (name: string, room: Setup["lastYear"], joinedAt = YEAR_AGO) => {
  const [first_name = "", last_name = ""] = name.split(" ")
  return student({ first_name, last_name, classroom: room, joinedAt })
}
const names = async (page: ReturnType<Setup["overview"]>) => (await page).students.map(({ displayName }) => displayName)
const pairs = async (page: ReturnType<Setup["overview"]>) => (await page).students.map((row) => [row.displayName, row.classroomName])

describe("DepartedStudentsQuery", () => {
  it(
    "un élève de l'an dernier, sans classe cette année : sa dernière classe et ses résultats ici",
    inRollback(async () => {
      const { lastYear, overview } = await setup()
      const awa = await former("Awa Koné", lastYear)
      await medal(await handIn(awa, await assignment(lastYear), 80), "gold")
      await medal(await handIn(awa, await assignment(lastYear), 60), "bronze")
      const row = { displayName: "Awa Koné", classroomName: "3ème 4", levelName: "3ème", schoolYear: "2025-2026", submittedCount: 2 }
      expect(await overview()).toEqual({
        schoolName: "Lycée Moderne de Bouaké",
        truncated: false,
        students: [{ ...row, medals: { bronze: 1, gold: 1 } }],
      })
    }),
  )

  it(
    "parti ailleurs, il garde ses résultats d'ici, jamais ceux obtenus ailleurs ni seul",
    inRollback(async () => {
      const { thisYear, other, overview } = await setup()
      const yao = await student({ first_name: "Yao", last_name: "Brou" })
      await join(yao, thisYear, { joinedAt: daysAgo(60), leftAt: daysAgo(30) })
      const elsewhere = await classroom({ school_id: other.id, school_year: "2026-2027" })
      await join(yao, elsewhere, { joinedAt: daysAgo(30) })
      await medal(await handIn(yao, await assignment(thisYear), 90), "silver")
      await medal(await handIn(yao, await assignment(elsewhere), 10), "diamond")
      const exercise = await create("exercises")
      await remediation(await done(yao, exercise, 0), exercise, 0)
      await medal(await done(yao, await create("exercises"), 100), "gold")

      const { students } = await overview()
      expect(students).toHaveLength(1)
      expect(students[0]).toMatchObject({ displayName: "Yao Brou", classroomName: "2nde C 1", submittedCount: 1 })
      expect(students[0]?.medals).toEqual({ silver: 1 })
    }),
  )

  it(
    "un exercice fait en remédiation dans une de ses classes est rendu",
    inRollback(async () => {
      const { lastYear, overview } = await setup()
      const awa = await former("Awa Koné", lastYear)
      const failed = await handIn(awa, await assignment(lastYear), 25)
      const given = await assignment(lastYear)
      await remediation(failed, { id: given.assignable_id }, 80, { classroom_assignment_id: given.id })
      expect((await overview()).students.map((row) => row.submittedCount)).toEqual([2])
    }),
  )

  it(
    "ni un présent, ni un jamais venu, ni un anonymisé ; sans résultat, aucune médaille",
    inRollback(async () => {
      const { lastYear, thisYear, other, overview } = await setup()
      const present = await student({ last_name: "Present" })
      await join(present, lastYear, { joinedAt: YEAR_AGO, leftAt: daysAgo(30) })
      await join(present, thisYear, { joinedAt: YEAR_AGO })
      await student({ last_name: "Ailleurs", classroom: await classroom({ school_id: other.id }) })
      await student({ last_name: "Anonyme", anonymized_at: daysAgo(1), classroom: lastYear, joinedAt: YEAR_AGO })
      await former("Fanta Diabaté", lastYear)
      const { students } = await overview()
      expect(students.map((row) => [row.displayName, row.submittedCount, row.medals])).toEqual([["Fanta Diabaté", 0, {}]])
    }),
  )

  it(
    "l'année la plus récente d'abord, puis par nom ; recherche sans casse ni accents ; liste plafonnée",
    inRollback(async () => {
      const { lastYear, past, overview } = await setup()
      const old = await classroom({ ...past, school_year: "2024-2025" })
      await former("Zoé Yao", lastYear)
      await former("Aya Bamba", old)
      await former("Éric Diabaté", lastYear)
      expect(await names(overview())).toEqual(["Éric Diabaté", "Zoé Yao", "Aya Bamba"])
      expect(await names(overview("eric"))).toEqual(["Éric Diabaté"])
      const capped = await overview("", 2)
      expect([capped.students.length, capped.truncated]).toEqual([2, true])
    }),
  )

  it(
    "un nombre fixe de requêtes",
    inRollback(async () => {
      const { lastYear, overview } = await setup()
      for (const score of [50, 51, 52]) await handIn(await former("Awa Koné", lastYear), await assignment(lastYear), score)
      expect(await countQueries(() => overview())).toBeLessThanOrEqual(5)
    }),
  )

  it(
    "la dernière classe : la plus récemment rejointe ici, l'adhésion la plus haute à égalité",
    inRollback(async () => {
      const { here, other, troisieme, past, lastYear, overview } = await setup()
      const old = await classroom({ school_id: here.id, name: "4ème 2", status: "archived", school_year: "2024-2025" })
      const awa = await student({ first_name: "Awa", last_name: "Koné" })
      await join(awa, old, { joinedAt: daysAgo(730), leftAt: YEAR_AGO })
      await join(awa, lastYear, { joinedAt: YEAR_AGO })
      await join(awa, await classroom({ school_id: other.id, name: "Ailleurs" }), { joinedAt: daysAgo(30), leftAt: daysAgo(1) })
      const tie = await classroom({ ...past, name: "3ème 5", level_id: troisieme.id })
      const yao = await student({ first_name: "Yao", last_name: "Kouamé" })
      for (const room of [lastYear, tie]) await join(yao, room, { joinedAt: YEAR_AGO, leftAt: daysAgo(30) })
      const { students } = await overview()
      expect(students.map((row) => [row.displayName, row.classroomName, row.levelName, row.schoolYear])).toEqual([
        ["Awa Koné", "3ème 4", "3ème", "2025-2026"],
        ["Yao Kouamé", "3ème 5", "3ème", "2025-2026"],
      ])
    }),
  )

  it(
    "présent : une adhésion non quittée d'une classe active de l'année, principale ou non",
    inRollback(async () => {
      const { here, lastYear, thisYear, overview } = await setup()
      const secondary = await student({ last_name: "Secondaire" })
      await join(secondary, lastYear, { joinedAt: YEAR_AGO, leftAt: daysAgo(30) })
      await join(secondary, thisYear, { joinedAt: daysAgo(30), primary: false })
      await former("A Archivée", await classroom({ school_id: here.id, name: "1ère D 2", status: "archived", school_year: "2026-2027" }))
      await former("A Ancienne", await classroom({ school_id: here.id, name: "Tle A 1", school_year: "2025-2026" }))
      expect(await pairs(overview())).toEqual([
        ["A Archivée", "1ère D 2"],
        ["A Ancienne", "Tle A 1"],
      ])
    }),
  )

  it(
    "dans une année : par nom, puis prénom, puis compte",
    inRollback(async () => {
      const { past, lastYear, overview } = await setup()
      const second = await classroom({ ...past, name: "3ème 6" })
      await former("Awa Koné", lastYear)
      await former("Adjoua Koné", lastYear)
      await former("Awa Koné", second)
      await former("Zoé Bamba", lastYear)
      expect(await pairs(overview())).toEqual([
        ["Zoé Bamba", "3ème 4"],
        ["Adjoua Koné", "3ème 4"],
        ["Awa Koné", "3ème 4"],
        ["Awa Koné", "3ème 6"],
      ])
    }),
  )

  it(
    "la recherche atteint un élève au-delà du plafond ; une liste au plafond n'est pas coupée",
    inRollback(async () => {
      const { lastYear, overview } = await setup()
      for (const name of ["Awa Koné", "Yao Brou", "Éric Diabaté"]) await former(name, lastYear)
      const found = await overview("kone", 1)
      expect([found.students.map((row) => row.displayName), found.truncated]).toEqual([["Awa Koné"], false])
      const full = await overview("", 3)
      expect([full.students.length, full.truncated]).toEqual([3, false])
    }),
  )

  it(
    "un devoir rendu deux fois compte une fois ; une session commencée ou abandonnée, non",
    inRollback(async () => {
      const { lastYear, overview } = await setup()
      const awa = await former("Awa Koné", lastYear)
      const given = await assignment(lastYear)
      await handIn(awa, given, 70)
      await handIn(awa, given, 75)
      const started = await assignment(lastYear)
      for (const status of ["started", "abandoned"]) {
        await session(awa, { id: started.assignable_id }, { status, classroom_assignment_id: started.id })
      }
      expect((await overview()).students.map((row) => row.submittedCount)).toEqual([1])
    }),
  )
})
