import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import reinstatements from "#server/api/school-admin/teacher-reinstatements.routes.ts"
import teachers from "#server/api/school-admin/teachers.routes.ts"
import { TeacherMaterialRepository } from "#server/infrastructure/identity/repositories/teacher-material-repository.ts"
import { assignment, attach, classroom, type Id, material, school, teacher, update } from "../../../school/queries/support.ts"
import { type Client, testApp, withDatabase } from "../../../support/index.ts"
import { auditsOf } from "../identity/support.ts"
import { refusal, seen } from "../teams/structure-support.ts"
import { assignmentOf, attachments, departed, departures, FORBIDDEN, NOT_FOUND, notice } from "./people-support.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp([reinstatements, teachers])

const path = (publicId: string) => `/api/school-admin/teachers/${publicId}/reinstatement` as const
const reinstate = async (client: Client, { public_id }: { public_id: string }) => seen(await client.post(path(public_id)))
const DONE = notice("Awa Koné est de nouveau dans l'établissement et doit redéclarer ses classes.")

async function setup() {
  const here = await school({ name: "Lycée Moderne de Bouaké" })
  const other = await school({ name: "Lycée Classique d'Abidjan" })
  const admin = await direction(here)
  const awa = await departed(here, admin.user, { first_name: "Awa", last_name: "Koné" })
  const nothing = async (user: Id = awa) => {
    expect(await attachments(user)).toEqual([])
    expect(await departures(user)).toMatchObject([{ reinstated_at: null }])
  }
  return { here, other, admin, awa, nothing }
}

describe("POST /school-admin/teachers/:public_id/reinstatement", () => {
  it(
    "GD-19 : rattaché de nouveau, sans classe, devoirs archivés gardés ; départ clos, tracé ; un second essai 404",
    inRollback(async () => {
      const { here, admin, awa } = await setup()
      const archived = await assignment(await classroom({ school_id: here.id }), {
        ...{ assigned_by_id: awa.id, status: "archived", archived_by_id: awa.id, archived_at: new Date() },
      })
      expect(await reinstate(admin, awa)).toEqual(DONE)
      expect(await attachments(awa)).toEqual([[here.id, true]])
      expect(await db().selectFrom("teacher_classrooms").select("id").where("teacher_id", "=", awa.id).execute()).toEqual([])
      expect((await assignmentOf(archived)).status).toBe("archived")
      expect(await departures(awa)).toMatchObject([{ reinstated_at: expect.any(Date), reinstated_by_id: admin.user.id }])
      expect(await auditsOf("teacher.reinstated")).toMatchObject([{ actor_id: admin.user.id, subject_id: awa.id }])

      expect(await reinstate(admin, awa)).toEqual(NOT_FOUND)
      expect(await reinstate(admin, { public_id: "usr-inconnu" })).toEqual(NOT_FOUND)
      expect(await auditsOf("teacher.reinstated")).toHaveLength(1)
    }),
  )

  it(
    "EPM-15 : retiré, puis une autre liste écrite ailleurs, puis réintégré : sa liste revient dans son ordre",
    inRollback(async () => {
      const { here, other, admin } = await setup()
      const [pc, svt, maths] = [await material("Physique-Chimie"), await material("SVT"), await material("Mathématiques")]
      const user = await teacher({ school: here, materials: [pc, svt] })
      await attach(user, other, { materials: [pc, svt] })
      const list = async ({ id }: Id) =>
        (
          await db()
            .selectFrom("teacher_school_materials")
            .select("material_id")
            .where("teacher_id", "=", user.id)
            .where("school_id", "=", id)
            .orderBy("created_at")
            .orderBy("id")
            .execute()
        ).map(({ material_id }) => material_id)
      expect((await admin.delete(`/api/school-admin/teachers/${user.public_id}`)).status).toBe(200)
      await new TeacherMaterialRepository().replace({ teacherId: user.id, schoolId: other.id, materialIds: [maths.id], at: new Date() })
      expect((await reinstate(admin, user)).status).toBe(200)
      expect([await list(here), await list(other)]).toEqual([[pc.id, svt.id], [maths.id]])
    }),
  )

  it(
    "ME-21 : rattaché ailleurs entre-temps : réintégré en secondaire, sans rien dire de l'autre établissement",
    inRollback(async () => {
      const { here, other, admin, awa } = await setup()
      await attach(awa, other, { primary: true })
      expect(await reinstate(admin, awa)).toEqual(DONE)
      expect(await attachments(awa)).toEqual([
        [other.id, true],
        [here.id, false],
      ])
    }),
  )

  it(
    "ME-22 : au plafond : le motif, la ligne reste, rien n'est écrit",
    inRollback(async () => {
      const { other, admin, awa } = await setup()
      for (const [index, of] of [other, await school(), await school()].entries()) await attach(awa, of, { primary: index === 0 })
      const limit = "Awa ne peut pas être réintégré pour l'instant : il a atteint le nombre d'établissements autorisé."
      expect(await reinstate(admin, awa)).toEqual(refusal(422, "alert", limit))
      expect(await attachments(awa)).toHaveLength(3)
      expect(await departures(awa)).toMatchObject([{ reinstated_at: null }])
    }),
  )

  it(
    "GD-20 : retiré d'un autre établissement : 404 ; établissement inactif : 403 ; rien n'est écrit",
    inRollback(async () => {
      const { here, other, admin, awa, nothing } = await setup()
      const fromB = await departed(other, admin.user)
      expect(await reinstate(admin, fromB)).toEqual(NOT_FOUND)
      await nothing(fromB)
      await update("schools", here.id, { status: "inactive" })
      expect(await reinstate(admin, awa)).toEqual(FORBIDDEN)
      await nothing()
    }),
  )

  it(
    "ED-31, droits : la vie scolaire et les autres comptes, rien n'est écrit",
    inRollback(async () => {
      const { here, awa, nothing } = await setup()
      for (const position of ["educator", "secretary"] as const)
        expect(await reinstate(await direction(here, position), awa)).toEqual(FORBIDDEN)
      await expectOwnSchoolOnly(`POST ${path(awa.public_id)}`)
      await nothing()
    }),
  )
})
