import { inRollback, nextNumber } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { StudentSearchModel } from "#contracts/school-admin/student-searches.ts"
import routes from "#server/api/school-admin/student-searches.routes.ts"
import { classroom, level, school, student } from "../../../school/queries/support.ts"
import { testApp, withDatabase } from "../../../support/index.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)

const PATH = "/api/school-admin/students/search"

async function setup() {
  const here = await school({ name: "Lycée Moderne de Bouaké" })
  const sixth = await classroom({ school_id: here.id, level_id: (await level("6ème", 1)).id, name: "6ème 3" })
  const terminal = await classroom({ school_id: here.id, level_id: (await level("Tle", 7)).id, name: "Tle D1" })
  const kouassi = (first_name: string, room = sixth, last_name = "Kouassi") =>
    student({ classroom: room, first_name, last_name, contact: `07${String(nextNumber()).padStart(8, "0")}` })
  const found = [await kouassi("Brou", terminal), await kouassi("Aya")]
  const admin = await direction(here, "secretary")
  const search = (q: string, extra = "") => admin.get<StudentSearchModel>(`${PATH}?q=${encodeURIComponent(q)}${extra}`)
  return { here, sixth, terminal, kouassi, found, search }
}

describe("GET /school-admin/students/search", () => {
  it(
    "leur classe et leur niveau, par nom puis prénom, lus aussi par un secrétaire ; ni téléphone, ni identifiant d'élève",
    inRollback(async () => {
      const { sixth, terminal, found, search } = await setup()
      const { status, json, text } = await search("  kouas ")
      const rows = [
        { displayName: "Aya Kouassi", classroomPublicId: sixth.public_id, classroomName: "6ème 3", levelName: "6ème" },
        { displayName: "Brou Kouassi", classroomPublicId: terminal.public_id, classroomName: "Tle D1", levelName: "Tle" },
      ]
      expect([status, json]).toEqual([200, { search: "kouas", searchable: true, students: rows, truncated: false }])
      for (const { contact, public_id } of found) {
        expect(text).not.toContain(public_id)
        expect(contact && text.includes(contact)).toBe(false)
      }
    }),
  )

  it(
    "moins de 3 lettres : pas de recherche ; personne ; un numéro ne trouve personne ; 80 caractères au plus",
    inRollback(async () => {
      const { found, search } = await setup()
      const read = async (q: string) => (await search(q)).json
      const none = { students: [], truncated: false }
      expect(await read("ko")).toEqual({ search: "ko", searchable: false, ...none })
      expect(await read("   ")).toEqual({ search: "", searchable: false, ...none })
      expect(await read("zzz")).toEqual({ search: "zzz", searchable: true, ...none })
      expect((await read(found[0]?.contact ?? "")).students).toEqual([])
      expect((await read("a".repeat(100))).search).toBe("a".repeat(80))
    }),
  )

  it(
    "20 au plus : 25 trouvés sont dits tronqués, 20 tout juste ne le sont pas",
    inRollback(async () => {
      const { kouassi, search } = await setup()
      for (let index = 0; index < 18; index++) await kouassi(`Prénom ${index}`)
      const seen = async () => {
        const { json } = await search("kouassi")
        return [json.students.length, json.truncated]
      }
      expect(await seen()).toEqual([20, false])
      for (let index = 18; index < 23; index++) await kouassi(`Prénom ${index}`)
      expect(await seen()).toEqual([20, true])
    }),
  )

  it(
    "jamais un élève d'un autre établissement, même avec un paramètre forgé",
    inRollback(async () => {
      const { kouassi, search } = await setup()
      const other = await school()
      await kouassi("Intrus", await classroom({ school_id: other.id }), "Étranger")
      expect((await search("etranger", `&school_id=${other.id}`)).json.students).toEqual([])
    }),
  )

  it(
    "droits",
    inRollback(() => expectOwnSchoolOnly(`GET ${PATH}?q=kouassi`)),
  )
})
