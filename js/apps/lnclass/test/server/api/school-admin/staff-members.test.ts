import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import routes from "#server/api/school-admin/staff-members.routes.ts"
import { create, daysAgo, type Id, school, direction as staff } from "../../../school/queries/support.ts"
import { clientFor, testApp, withDatabase } from "../../../support/index.ts"
import { auditsOf } from "../identity/support.ts"
import { refusal, seen, staffOf, update } from "../teams/structure-support.ts"
import { NOT_FOUND, notice } from "./people-support.ts"
import { expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)

type User = { id: number; public_id: string; role: string }
const path = (publicId: string) => `/api/school-admin/school/staff/${publicId}` as const
const FORBIDDEN = refusal(403, "alert", "Vous ne pouvez pas retirer ce compte.")

async function setup() {
  const here = await school({ name: "Lycée Moderne de Bouaké" })
  const arrival = (days: number, attributes = {}) => ({ joined_via: "code", created_at: daysAgo(days), ...attributes })
  const kofi = await staff(here, arrival(10), { first_name: "Kofi", last_name: "Yao" })
  const aya = await staff(here, arrival(2), { first_name: "Aya", last_name: "Koné", gender: "female" })
  const remove = async (by: User, target: { public_id: string }) => seen(await (await clientFor(by)).delete(path(target.public_id)))
  const nothing = async () => {
    expect([(await staffOf(kofi))?.archived_at, (await staffOf(aya))?.archived_at]).toEqual([null, null])
    expect(await auditsOf("school_staff.archived")).toEqual([])
  }
  return { here, arrival, kofi, aya, remove, nothing }
}
const sessionsOf = async ({ id }: Id) => (await db().selectFrom("sessions").select("id").where("user_id", "=", id).execute()).length

describe("DELETE /school-admin/school/staff/:public_id", () => {
  it(
    "ID-12 : Kofi retire Aya : archivée par lui, ses sessions fermées, tracé ; deux onglets ou compte inconnu 404",
    inRollback(async () => {
      const { here, kofi, aya, remove } = await setup()
      const hers = await clientFor(aya)
      expect(await remove(kofi, aya)).toEqual(notice("Aya Koné a été retirée de la direction."))
      expect(await staffOf(aya)).toMatchObject({ archived_by_id: kofi.id, archived_at: expect.any(Date) })
      expect((await staffOf(kofi))?.archived_at).toBeNull()
      expect([await sessionsOf(aya), await sessionsOf(kofi)]).toEqual([0, 1])
      expect((await hers.delete(path(kofi.public_id))).status).toBe(401)
      const audit = { actor_id: kofi.id, subject_type: "User", subject_id: aya.id, metadata: { school_id: here.id, joined_via: "code" } }
      expect(await auditsOf("school_staff.archived")).toMatchObject([audit])

      for (const target of [aya, { public_id: "inconnu" }]) expect(await remove(kofi, target)).toEqual(NOT_FOUND)
      expect(await auditsOf("school_staff.archived")).toHaveLength(1)
    }),
  )

  it(
    "ID-13, ID-14, ID-15 : une arrivée récente et soi-même 403, une direction d'ailleurs 404, rien n'est écrit",
    inRollback(async () => {
      const { arrival, kofi, aya, remove, nothing } = await setup()
      expect(await remove(aya, kofi)).toEqual(FORBIDDEN)
      expect(await remove(kofi, kofi)).toEqual(FORBIDDEN)
      expect(await remove(kofi, await staff(await school(), arrival(30)))).toEqual(NOT_FOUND)
      await nothing()
    }),
  )

  it(
    "ED-32 : un secrétaire là depuis 30 jours ne retire pas le chef d'établissement",
    inRollback(async () => {
      const { here, arrival, remove, nothing } = await setup()
      const head = await staff(here, arrival(40, { position: "head" }))
      expect(await remove(await staff(here, arrival(30, { position: "secretary" })), head)).toEqual(FORBIDDEN)
      expect((await staffOf(head))?.archived_at).toBeNull()
      await nothing()
    }),
  )

  it(
    "ID-16 : établissement désactivé : 403",
    inRollback(async () => {
      const { here, kofi, aya, remove, nothing } = await setup()
      await update("schools", here, { status: "inactive" })
      expect(await remove(kofi, aya)).toEqual(FORBIDDEN)
      await nothing()
    }),
  )

  it(
    "B4 : une session qui a survécu à l'archivage de son compte ne retire plus personne",
    inRollback(async () => {
      const { kofi, aya } = await setup()
      const client = await clientFor(kofi)
      const archived = { archived_at: new Date(), archived_by_id: (await create("users", { role: "team" })).id }
      await db().updateTable("school_staffs").set(archived).where("user_id", "=", kofi.id).execute()
      expect((await client.delete(path(aya.public_id))).status).toBe(403)
      expect((await staffOf(aya))?.archived_at).toBeNull()
      expect(await auditsOf("school_staff.archived")).toEqual([])
    }),
  )

  it(
    "droits, rien n'est écrit",
    inRollback(async () => {
      const { aya, nothing } = await setup()
      await expectOwnSchoolOnly(`DELETE ${path(aya.public_id)}`)
      await nothing()
    }),
  )
})
