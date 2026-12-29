import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { SchoolCode } from "@lnclass/domain/school/entities/school-code"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { CodeRegenerationModel } from "#contracts/teams/code-regenerations.ts"
import schoolStaffRegistrations from "#server/api/identity/school-staff-registrations.routes.ts"
import codeRegenerations from "#server/api/teams/code-regenerations.routes.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import classroomLinksJob from "#server/jobs/classroom/regenerate-classroom-links.job.ts"
import { InlineQueue, type Job, setQueue } from "#server/jobs/runner.ts"
import schoolCodesJob from "#server/jobs/school/regenerate-school-codes.job.ts"
import { createClassroom, lastSchoolYear, schoolYear } from "../../../catalog/queries/support.ts"
import { importReport, rows } from "../../../catalog/repositories/support.ts"
import { expectRights, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp([codeRegenerations, schoolStaffRegistrations])

const PATH = "/api/teams/schools/code-regenerations"
let sent: [string, object | undefined][] = []
let accepts = true
beforeEach(() => {
  sent = []
  accepts = true
  setQueue({
    async enqueue(name, payload) {
      if (accepts) sent.push([name, payload])
      return accepts
    },
  })
})
afterEach(() => setQueue(null))

async function world() {
  const drena = await create("drenas", { name: "Abidjan 1" })
  const lycee = await create("schools", { drena_id: drena.id, name: "Lycée Moderne de Cocody", school_type: "public" })
  const college = await create("schools", { drena_id: drena.id, name: "Collège Saint Paul", school_type: "private" })
  for (const name of ["6e 1", "6e 2"]) await createClassroom({ school_id: lycee.id, name })
  await createClassroom({ school_id: college.id, name: "6e 1" })
  return { drena, lycee, college }
}
const admin = () => signInAs("team", { team_role: "admin" })
const launch = (selection: object, given: object = {}) => ({ target: "school_codes", current_year_only: "1", selection, ...given })
const windowOf = async (query: string) => (await (await admin()).get<CodeRegenerationModel>(`${PATH}/new?${query}`)).json

it(
  "RM-09, RM-22 : l'admin seulement, sur les deux adresses et pour les deux cibles, même inconnue",
  inRollback(async () => {
    const { drena } = await world()
    for (const target of ["school_codes", "classroom_links"]) {
      const body = launch({ drena: drena.public_id }, { target })
      const rights = { visitor: 401, student: 403, teacher: 403, school_admin: 403 }
      await expectRights(`GET ${PATH}/new?target=${target}&drena=${drena.public_id}`, rights)
      await expectRights(`POST ${PATH}`, rights, { body })
      for (const team_role of ["content", "field"] as const) {
        const member = await signInAs("team", { team_role })
        expect((await member.get(`${PATH}/new?target=${target}`)).status).toBe(403)
        expect((await member.post(PATH, body)).status).toBe(403)
        expect((await member.get(`${PATH}/new?target=users`)).status).toBe(403)
      }
    }
    expect([sent, await rows("import_reports")]).toEqual([[], []])
  }),
)

describe("la fenêtre recompte la sélection", () => {
  it(
    "une DRENA : le nombre d'établissements et son nom, jamais un code",
    inRollback(async () => {
      const { drena, lycee } = await world()
      const reply = await (await admin()).get(`${PATH}/new?target=school_codes&drena=${drena.public_id}`)
      expect(reply.json).toEqual({
        target: "school_codes",
        selection: { drena: drena.public_id },
        currentYearOnly: true,
        count: 2,
        scope: { drenaName: "Abidjan 1", schoolName: null },
        schoolYear,
      })
      expect(reply.text).not.toContain(lycee.school_code)
    }),
  )

  it(
    "RM-06 : sans DRENA, les autres filtres ; une valeur hors liste ne filtre pas",
    inRollback(async () => {
      await world()
      expect(await windowOf("target=school_codes&school_type=private&search=saint")).toMatchObject({
        selection: { school_type: "private", search: "saint" },
        count: 1,
        scope: { drenaName: null, schoolName: null },
      })
    }),
  )

  it(
    "RM-19 : les classes de l'année par défaut, toutes les années sur demande",
    inRollback(async () => {
      const { lycee } = await world()
      await createClassroom({ school_id: lycee.id, name: "6e 1", school_year: lastSchoolYear })
      const path = `target=classroom_links&school=${lycee.public_id}`
      const scope = { drenaName: "Abidjan 1", schoolName: "Lycée Moderne de Cocody" }
      expect(await windowOf(path)).toMatchObject({ currentYearOnly: true, count: 2, scope: { schoolName: scope.schoolName } })
      expect(await windowOf(`${path}&all_years=1`)).toMatchObject({ currentYearOnly: false, count: 3 })
    }),
  )

  it(
    "un établissement sans classe active : zéro ; une cible inconnue est introuvable",
    inRollback(async () => {
      const empty = await create("schools")
      expect(await windowOf(`target=classroom_links&school=${empty.public_id}`)).toMatchObject({ count: 0 })
      const client = await admin()
      expect((await client.get(`${PATH}/new?target=users`)).status).toBe(404)
      expect((await client.get(`${PATH}/new`)).status).toBe(404)
      expect((await client.post(PATH, launch({}, { target: "users" }))).status).toBe(404)
    }),
  )
})

describe("le lancement", () => {
  it(
    "RM-01, RM-15, RM-16 : une DRENA ou un établissement, sans nombre à taper ; le rapport garde la sélection et le compte",
    inRollback(async () => {
      const { drena, lycee } = await world()
      const client = await admin()
      for (const [target, selection, job, message] of [
        ["school_codes", { drena: drena.public_id }, "school/regenerate_school_codes", "Régénération des codes lancée."],
        [
          "classroom_links",
          { school: lycee.public_id },
          "classroom/regenerate_classroom_links",
          "Régénération des liens des classes lancée.",
        ],
      ] as const) {
        const reply = await client.post(PATH, launch(selection, { target }))
        const report = (await rows("import_reports")).find(({ kind }) => kind === target)
        expect(report).toMatchObject({ status: "queued", imported_by_id: client.user.id, checksum_sha256: null })
        expect(report?.details).toEqual({
          selection: { ...selection, school_year: target === "school_codes" ? null : schoolYear },
          expected_count: 2,
        })
        expect(sent.at(-1)).toEqual([job, { reportId: report?.id }])
        expect(reply).toMatchObject({
          status: 200,
          json: { redirect: `/teams/imports/${report?.public_id}`, flash: { kind: "notice", message } },
        })
      }
    }),
  )

  it(
    "RM-06 : un nombre faux est refusé dans la fenêtre, recomptée, et rien n'est créé ; le bon nombre lance",
    inRollback(async () => {
      await world()
      const client = await admin()
      const selection = { status: "active" }
      expect(await client.post(PATH, launch(selection, { typed_count: "1" }))).toMatchObject({
        status: 422,
        json: { errors: { typed_count: ["Tapez 2 pour confirmer."] }, model: { target: "school_codes", selection, count: 2 } },
      })
      expect([sent, await rows("import_reports")]).toEqual([[], []])
      expect((await client.post(PATH, launch(selection, { typed_count: "2" }))).status).toBe(200)
      expect(sent).toHaveLength(1)
    }),
  )

  it(
    "RM-07 : une sélection vide est refusée avec sa raison",
    inRollback(async () => {
      expect(await (await admin()).post(PATH, launch({ search: "introuvable" }, { typed_count: "0" }))).toMatchObject({
        status: 422,
        json: { errors: { base: ["Aucun établissement à régénérer."] }, model: { count: 0 } },
      })
      expect(await rows("import_reports")).toEqual([])
    }),
  )

  it(
    "RM-08 : une régénération du même genre tourne : une information mène à elle",
    inRollback(async () => {
      const { drena } = await world()
      const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000)
      const given = { checksum_sha256: null }
      const running = await importReport({ ...given, kind: "school_codes", status: "importing", started_at: ago(1), created_at: ago(60) })
      await importReport({ ...given, kind: "classroom_links", status: "completed", finished_at: ago(0), created_at: ago(1) })
      expect((await (await admin()).post(PATH, launch({ drena: drena.public_id }))).json).toEqual({
        redirect: `/teams/imports/${running.public_id}`,
        flash: {
          kind: "info",
          title: "Régénération déjà en cours",
          message: "Une régénération des codes est déjà en cours : voici son avancement.",
        },
      })
      expect([sent.length, (await rows("import_reports")).length]).toEqual([0, 2])
    }),
  )

  it(
    "la file refuse la tâche : le rapport est en échec avec sa raison, l'admin est invité à réessayer",
    inRollback(async () => {
      const { drena } = await world()
      accepts = false
      const reply = await (await admin()).post(PATH, launch({ drena: drena.public_id }))
      const [report] = await rows("import_reports")
      expect(report).toMatchObject({ status: "failed", import_errors: [{ code: "not_enqueued" }] })
      expect(reply.json).toEqual({
        redirect: "/teams/imports",
        flash: { kind: "alert", message: "La régénération n'a pas pu être lancée. Réessayez dans un instant." },
      })
    }),
  )
})

describe("de bout en bout, la tâche jouée", () => {
  const relaunched = async (target: string) => {
    const drena = await create("drenas", { name: "Abidjan 1" })
    const old = new Date(Date.now() - 86_400_000)
    const school = await create("schools", { drena_id: drena.id, school_code: "k7m4qz", created_at: old })
    const classroom = await createClassroom({ school_id: school.id, created_at: old })
    setQueue(new InlineQueue([schoolCodesJob as unknown as Job, classroomLinksJob as unknown as Job]))
    expect((await (await admin()).post(PATH, launch({ school: school.public_id }, { target }))).status).toBe(200)
    return { school, classroom }
  }

  it(
    "RM-03 : l'ancien code n'inscrit plus une direction, le nouveau oui",
    inRollback(async () => {
      const { school } = await relaunched("school_codes")
      const { school_code } = await db().selectFrom("schools").select("school_code").where("id", "=", school.id).executeTakeFirstOrThrow()
      expect(school_code).not.toBe("k7m4qz")
      const register = (code: string) =>
        visitor().post("/api/school-staff-signup", {
          last_name: "Kouassi",
          first_name: "Aya Marie",
          gender: "female",
          contact: "07 01 02 03 04",
          pin: "4821",
          pin_confirmation: "4821",
          school_code: code,
          position: "head",
        })
      expect(await register("K7M-4QZ")).toMatchObject({
        status: 422,
        json: { errors: { school_code: [expect.stringContaining("Code d'établissement invalide")] } },
      })
      expect(await register(SchoolCode.display(school_code))).toMatchObject({
        status: 200,
        json: { redirect: "/school-admin/classrooms" },
      })
      expect((await rows("school_staffs")).map(({ school_id }) => school_id)).toEqual([school.id])
    }),
  )

  it(
    "RM-18 : l'ancien lien de la classe est mort, le nouveau se lit",
    inRollback(async () => {
      const { classroom } = await relaunched("classroom_links")
      const { link_token } = await db()
        .selectFrom("classrooms")
        .select("link_token")
        .where("id", "=", classroom.id)
        .executeTakeFirstOrThrow()
      const classrooms = new ClassroomRepository()
      expect(link_token).not.toBe(classroom.link_token)
      expect(await classrooms.findByLinkToken({ linkToken: classroom.link_token })).toBeNull()
      expect(await classrooms.findByLinkToken({ linkToken: link_token })).toMatchObject({ id: classroom.id })
    }),
  )
})
