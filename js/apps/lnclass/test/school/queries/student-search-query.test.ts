import { describe, expect, it } from "vitest"
import { StudentSearchQuery } from "#server/infrastructure/school/queries/student-search-query.ts"
import { classroom, countQueries, database, inRollback, join, lastYear, level, school, student, teacher } from "./support.ts"

database()

const query = new StudentSearchQuery()

async function setup() {
  const here = await school()
  const sixth = await classroom({ school_id: here.id, level_id: (await level("6ème", 1)).id, name: "6ème 3" })
  const terminal = await classroom({ school_id: here.id, level_id: (await level("Tle", 7)).id, name: "Tle D1" })
  const kouassi = (first_name: string, room = sixth, attributes: Parameters<typeof student>[0] = {}) =>
    student({ classroom: room, first_name, last_name: "Kouassi", ...attributes })
  await kouassi("Brou", terminal)
  await kouassi("Aya", sixth, { contact: "0701020304" })
  const rows = (term: string, limit?: number) => query.call({ schoolId: here.id, term, ...(limit ? { limit } : {}) })
  const names = async (term: string, limit?: number) => (await rows(term, limit)).map(({ displayName }) => displayName)
  return { here, sixth, terminal, kouassi, rows, names }
}

describe("StudentSearchQuery", () => {
  it(
    "les deux Kouassi avec leur classe et leur niveau, par nom puis prénom, sans numéro",
    inRollback(async () => {
      const { sixth, terminal, rows } = await setup()
      expect(await rows("kouas")).toEqual([
        { displayName: "Aya Kouassi", classroomPublicId: sixth.public_id, classroomName: "6ème 3", levelName: "6ème" },
        { displayName: "Brou Kouassi", classroomPublicId: terminal.public_id, classroomName: "Tle D1", levelName: "Tle" },
      ])
    }),
  )

  it(
    "sans casse ni accents, prénom ou nom d'abord",
    inRollback(async () => {
      const { names } = await setup()
      for (const term of ["AYA KOUASSI", "kouassi aya", "Aÿa", "  aya   kouassi "]) expect(await names(term), term).toEqual(["Aya Kouassi"])
    }),
  )

  it(
    "ni autre établissement, ni retiré, ni classe archivée ou de l'an dernier, ni anonymisé, ni enseignant, ni adhésion secondaire",
    inRollback(async () => {
      const { here, sixth, kouassi, names } = await setup()
      await kouassi("Ailleurs", await classroom())
      await kouassi("Archivé", await classroom({ school_id: here.id, status: "archived" }))
      await kouassi("Passé", await classroom({ school_id: here.id, school_year: lastYear() }))
      await kouassi("Retiré", sixth, { leftAt: new Date() })
      await kouassi("Anonyme", sixth, { anonymized_at: new Date() })
      await teacher({ school: here, classrooms: [sixth], first_name: "Prof", last_name: "Kouassi" })
      await join(await student({ first_name: "Secondaire", last_name: "Kouassi" }), sixth, { primary: false })
      expect(await names("kouassi")).toEqual(["Aya Kouassi", "Brou Kouassi"])
    }),
  )

  it(
    "sous trois lettres, rien n'est lu",
    inRollback(async () => {
      const { names } = await setup()
      for (const term of ["ko", "  ko  "]) {
        expect(await countQueries(async () => expect(await names(term)).toEqual([]))).toBe(0)
      }
      expect([StudentSearchQuery.isSearchable("ko"), StudentSearchQuery.isSearchable("kou")]).toEqual([false, true])
    }),
  )

  it(
    "la limite borne les lignes lues, en une requête",
    inRollback(async () => {
      const { sixth, names } = await setup()
      for (let index = 0; index < 25; index++) await student({ classroom: sixth, first_name: `Élève ${index}`, last_name: "Koné" })
      expect([(await names("kone")).length, (await names("kone", 5)).length]).toEqual([21, 5])
      expect(await countQueries(() => names("kone"))).toBe(1)
    }),
  )

  it(
    "un numéro de téléphone ne trouve personne",
    inRollback(async () => {
      const { names } = await setup()
      expect(await names("0701020304")).toEqual([])
    }),
  )
})
