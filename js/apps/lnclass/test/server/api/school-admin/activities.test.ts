import { inRollback } from "@lnclass/db/testing"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { ActivityModel } from "#contracts/school-admin/activities.ts"
import routes from "#server/api/school-admin/activities.routes.ts"
import { SchoolActivityQuery } from "#server/infrastructure/school/queries/school-activity-query.ts"
import {
  assignment,
  classroom,
  create,
  daysAgo,
  hoursAgo,
  level,
  school,
  student,
  teacher,
  travelTo,
  YEAR,
} from "../../../school/queries/support.ts"
import { testApp, withDatabase } from "../../../support/index.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)
afterEach(() => vi.restoreAllMocks())

const PATH = "/api/school-admin/activity"
const NOW = new Date("2026-10-04T11:00:00Z")

async function setup() {
  travelTo(NOW)
  const here = await school({ name: "Lycée moderne de Cocody" })
  const inLevel = async (name: string, of = "3ème") =>
    classroom({ school_id: here.id, name, school_year: YEAR, level_id: (await level(of)).id })
  const [troisieme, sixieme] = [await inLevel("3ème 2"), await inLevel("6ème 1", "6ème")]
  const kouassi = await teacher({ school: here, at: daysAgo(90), gender: "male", last_name: "Kouassi" })
  const given = async (title: string, at: Date, by = kouassi) =>
    assignment(troisieme, { assigned_by_id: by.id, assignable_id: (await create("exercises", { title })).id, assigned_at: at })
  const joined = (first_name: string, last_name: string, joinedAt: Date) => student({ classroom: sixieme, first_name, last_name, joinedAt })
  const admin = await direction(here)
  const read = async (client = admin, query = "") => (await client.get<ActivityModel>(`${PATH}${query}`)).json
  return { here, troisieme, sixieme, kouassi, given, joined, admin, read }
}

describe("GET /school-admin/activity", () => {
  it(
    "du plus récent au plus ancien, le jour du serveur, et rien qu'une ligne ne montre pas",
    inRollback(async () => {
      const { here, troisieme, sixieme, given, joined, admin } = await setup()
      await given("Les fractions", new Date("2026-10-04T10:42:00Z"))
      await joined("Moussa", "Bamba", new Date("2026-10-03T16:05:00Z"))
      const traore = await teacher({ school: here, at: new Date("2026-09-29T09:30:00Z"), gender: "female", last_name: "Traoré" })
      const { status, json, text } = await admin.get(PATH)
      const teacherOf = (gender: string, lastName: string) => ({ gender, lastName })
      expect([status, json]).toEqual([
        200,
        {
          today: "2026-10-04",
          events: [
            {
              ...{ kind: "assignment", at: "2026-10-04T10:42:00.000Z", teacher: teacherOf("male", "Kouassi") },
              ...{ exerciseTitle: "Les fractions", classroom: { publicId: troisieme.public_id, name: "3ème 2" } },
            },
            {
              ...{ kind: "student_joined", at: "2026-10-03T16:05:00.000Z", firstName: "Moussa", lastInitial: "B" },
              classroom: { publicId: sixieme.public_id, name: "6ème 1" },
            },
            { kind: "teacher_joined", at: "2026-09-29T09:30:00.000Z", teacher: teacherOf("female", "Traoré") },
          ],
        },
      ])
      for (const hidden of ["Bamba", traore.public_id]) expect(text).not.toContain(hidden)
    }),
  )

  it(
    "un enseignant anonymisé n'est jamais nommé",
    inRollback(async () => {
      const { here, given, admin } = await setup()
      const gone = await teacher({ school: here, at: daysAgo(90), last_name: "Secret", anonymized_at: daysAgo(1) })
      await given("Pythagore", hoursAgo(1), gone)
      const { json, text } = await admin.get<ActivityModel>(PATH)
      expect(json.events).toMatchObject([{ kind: "assignment", teacher: null, exerciseTitle: "Pythagore" }])
      expect(text).not.toContain("Secret")
    }),
  )

  it(
    "vide après 30 jours ; l'établissement est celui du compte, jamais un paramètre",
    inRollback(async () => {
      const { here, given, admin, read } = await setup()
      await given("Ancien", daysAgo(31))
      expect((await read()).events).toEqual([])
      await given("Les fractions", hoursAgo(1))
      const stranger = await direction(await school())
      expect((await read(stranger, `?school_id=${here.id}`)).events).toEqual([])
      expect((await read(admin)).events).toHaveLength(1)
    }),
  )

  it(
    "la base ne répond pas : 503 ; une autre erreur n'est pas avalée",
    inRollback(async () => {
      const { admin } = await setup()
      const reading = vi.spyOn(SchoolActivityQuery.prototype, "call")
      vi.spyOn(console, "error").mockImplementation(() => {})
      reading.mockRejectedValueOnce(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }))
      const { status, json } = await admin.get(PATH)
      expect([status, json]).toEqual([503, { error: "unavailable" }])
      reading.mockRejectedValueOnce(new TypeError("défaut du programme"))
      expect((await admin.get(PATH)).status).toBe(500)
    }),
  )

  it(
    "droits",
    inRollback(() => expectOwnSchoolOnly(`GET ${PATH}`)),
  )
})
