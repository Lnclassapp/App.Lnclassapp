import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import { expect, it } from "vitest"
import { schoolStaffBlock } from "#server/api/teams/school-staff-block.ts"
import routes from "#server/api/teams/school-staff-members.routes.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { clientFor, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { auditsOf } from "../identity/support.ts"
import { daysAgo, direction, field, outsiders, refusal, seen, staffOf, structure, update } from "./structure-support.ts"

withDatabase()
testApp(routes)

type Target = { public_id: string }
const path = (school: Target, user: Target) => `/api/teams/schools/${school.public_id}/staff/${user.public_id}` as const
const done = (message: string) => ({ status: 200, json: { flash: { kind: "notice", message } } })
const FORBIDDEN = refusal(403, "alert", "Vous ne pouvez pas retirer ce compte.")
const NOT_FOUND = refusal(404, "alert", "Introuvable.")

async function setup() {
  const { school, schoolWith } = await structure()
  const arrival = (joined_via: string, days: number) => ({ joined_via, created_at: daysAgo(days) })
  const kofi = await direction(school, { first_name: "Kofi", last_name: "Yao", gender: "male" }, arrival("code", 2))
  const aya = await direction(school, { first_name: "Aya", last_name: "Koné", gender: "female" }, arrival("invitation", 20))
  const intact = async () => {
    expect([(await staffOf(kofi))?.archived_at, (await staffOf(aya))?.archived_at]).toEqual([null, null])
    expect(await auditsOf("school_staff.archived")).toEqual([])
  }
  const blockFor = async (team_role: "admin" | "content" | "field") => {
    const found = await new SchoolRepository().findByPublicId({ publicId: school.public_id })
    if (!found) throw new Error("établissement introuvable")
    const { id } = await create("users", { role: "team", team_role })
    return schoolStaffBlock(new Actor({ id, role: "team", teamRole: team_role }), found)
  }
  return { school, schoolWith, kofi, aya, intact, blockFor }
}

it(
  "ID-18 : retiré de la direction : archivé par le membre, sessions fermées, tracé",
  inRollback(async () => {
    const { school, kofi, aya, blockFor } = await setup()
    await clientFor(kofi)
    const member = await field({ first_name: "Awa", last_name: "Bamba" })
    expect(seen(await member.delete(path(school, kofi)))).toEqual(done("Kofi Yao a été retiré de la direction."))
    expect(await staffOf(kofi)).toMatchObject({ archived_by_id: member.user.id, archived_at: expect.any(Date) })
    expect(await db().selectFrom("sessions").select("id").where("user_id", "=", kofi.id).execute()).toEqual([])
    expect(await auditsOf("school_staff.archived")).toMatchObject([
      { actor_id: member.user.id, subject_id: kofi.id, metadata: { school_id: school.id, joined_via: "code" } },
    ])
    const { staff, byCodeCount, codeCap, archived } = await blockFor("field")
    expect({ staff: staff.map(({ name }) => name), byCodeCount, codeCap }).toEqual({ staff: ["Aya Koné"], byCodeCount: 0, codeCap: 3 })
    expect(archived).toMatchObject([{ name: "Kofi Yao", gender: "male", archivedByName: "Awa Bamba" }])
    const [removed] = archived
    expect(Number(removed?.deletionDueAt) - Number(removed?.archivedAt)).toBe(30 * 86_400_000)

    expect(seen(await member.delete(path(school, kofi)))).toEqual(NOT_FOUND)
    expect(await auditsOf("school_staff.archived")).toHaveLength(1)
    expect(seen(await member.delete(path(school, aya)))).toEqual(done("Aya Koné a été retirée de la direction."))
  }),
)

it(
  "le bloc « Direction » : ce que chaque rôle de l'équipe peut faire, et aucun identifiant interne",
  inRollback(async () => {
    const { kofi, aya, blockFor } = await setup()
    const rights = async (role: "admin" | "content" | "field") => {
      const { staff, canRestore, canChangePosition } = await blockFor(role)
      return [staff.map(({ removable }) => removable), canRestore, canChangePosition]
    }
    expect(await rights("admin")).toEqual([[true, true], true, true])
    expect(await rights("field")).toEqual([[true, true], true, true])
    expect(await rights("content")).toEqual([[false, false], false, false])
    const { staff } = await blockFor("field")
    expect(new Set(staff.map(({ publicId }) => publicId))).toEqual(new Set([kofi.public_id, aya.public_id]))
    for (const row of staff)
      expect(Object.keys(row).sort()).toEqual(["isViewer", "joinedAt", "joinedVia", "name", "position", "publicId", "removable"])
  }),
)

it(
  "hors de l'équipe, membre « contenu » ou second facteur non vérifié : refusé, rien n'est écrit",
  inRollback(async () => {
    const { school, kofi, intact } = await setup()
    await expectRights(`DELETE ${path(school, kofi)}`, { ...outsiders, team: 200 })
    await expectRights(`DELETE ${path(school, kofi)}`, { teacher: 403, school_admin: 403 }, { options: { schoolId: school.id } })
    expect(seen(await (await signInAs("team", { team_role: "content" })).delete(path(school, kofi)))).toEqual(FORBIDDEN)
    const unverified = await signInAs("team", { team_role: "field" }, { isVerified: false })
    expect(await unverified.delete(path(school, kofi))).toMatchObject({ status: 401, json: { redirect: "/second-factor/new" } })
    await intact()
  }),
)

it(
  "direction d'un autre établissement, établissement ou compte inconnu : 404, rien n'est écrit",
  inRollback(async () => {
    const { school, schoolWith, kofi, intact } = await setup()
    const zadi = await direction(await schoolWith())
    const unknown = { public_id: "inconnu" }
    const member = await field()
    for (const target of [path(school, zadi), path(unknown, kofi), path(school, unknown)])
      expect(seen(await member.delete(target))).toEqual(NOT_FOUND)
    expect((await staffOf(zadi))?.archived_at).toBeNull()
    await intact()
  }),
)

it(
  "un administrateur retire aussi, même dans un établissement désactivé",
  inRollback(async () => {
    const { school, aya } = await setup()
    await update("schools", school, { status: "inactive" })
    expect((await (await signInAs("team")).delete(path(school, aya))).status).toBe(200)
    expect((await staffOf(aya))?.archived_at).not.toBeNull()
  }),
)
