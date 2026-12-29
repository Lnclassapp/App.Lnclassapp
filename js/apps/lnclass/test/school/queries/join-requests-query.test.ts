import type { SchoolJoinRequestsTable } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { Insertable } from "kysely"
import { describe, expect, it } from "vitest"
import { JoinRequestsQuery } from "#server/infrastructure/school/queries/join-requests-query.ts"
import { attach, database, daysAgo, type Id, inRollback, material, school, teacher, teaches } from "./support.ts"

database()

const query = new JoinRequestsQuery()

const request = async (at: Id, from?: Id, attributes: Partial<Insertable<SchoolJoinRequestsTable>> = {}) =>
  create("school_join_requests", {
    school_id: at.id,
    teacher_id: (from ?? (await teacher({ school: null }))).id,
    status: "pending",
    ...(attributes.status ? { decided_at: new Date(), decided_via: "team" } : {}),
    ...attributes,
  })

async function setup() {
  const here = await school({ name: "Lycée Classique d'Abidjan" })
  const awa = await teacher({ school: null, contact: "0501020304" })
  await teaches(awa, here, [await material("SVT")])
  const older = await request(here, awa, { created_at: daysAgo(2) })
  const newer = await request(here, undefined, { created_at: daysAgo(1) })
  await request(here, undefined, { status: "rejected" })
  const elsewhere = await request(await school())
  return { here, awa, older, newer, elsewhere }
}

describe("JoinRequestsQuery", () => {
  it(
    "pour l'équipe : les demandes en attente, la plus ancienne d'abord, avec le numéro et la matière",
    inRollback(async () => {
      const { here, older, newer } = await setup()
      const rows = await query.forSchool({ schoolPublicId: here.public_id })
      expect(rows.map(({ publicId }) => publicId)).toEqual([older.public_id, newer.public_id])
      expect(rows[0]).toMatchObject({ name: "Awa Koné", contact: "0501020304", createdAt: older.created_at })
      expect(rows[0]?.materials.map(({ name, category }) => [name, category])).toEqual([["SVT", "science"]])
    }),
  )

  it(
    "l'auteur d'une demande a rejoint un établissement par ailleurs : l'équipe et le collègue ne la voient plus",
    inRollback(async () => {
      const { here, awa, newer } = await setup()
      const colleague = await teacher({ school: here })
      await attach(awa, await school())
      expect((await query.forSchool({ schoolPublicId: here.public_id })).map(({ publicId }) => publicId)).toEqual([newer.public_id])
      const seen = await query.forColleague({ teacherId: colleague.id, schoolId: here.id })
      expect(seen?.requests.map(({ publicId }) => publicId)).toEqual([newer.public_id])
    }),
  )

  it(
    "pour un collègue actif : la même liste sans le numéro, et le nom de l'établissement",
    inRollback(async () => {
      const { here, older, newer } = await setup()
      const colleague = await teacher({ school: here })
      const pending = await query.forColleague({ teacherId: colleague.id, schoolId: here.id })
      expect(pending?.schoolName).toBe("Lycée Classique d'Abidjan")
      expect(pending?.requests.map(({ publicId }) => publicId)).toEqual([older.public_id, newer.public_id])
      expect(Object.keys(pending?.requests[0] ?? {}).sort()).toEqual(["createdAt", "materials", "name", "publicId"])
    }),
  )

  it(
    "un collègue d'ailleurs, ou sans demande en attente : null",
    inRollback(async () => {
      await setup()
      const other = await school()
      expect(await query.forColleague({ teacherId: (await teacher({ school: other })).id, schoolId: other.id })).toBeNull()
      expect(await query.forColleague({ teacherId: (await teacher({ school: null })).id, schoolId: null })).toBeNull()
    }),
  )

  it(
    "un collègue de deux établissements ne voit que les demandes de l'établissement courant",
    inRollback(async () => {
      const { here } = await setup()
      const colleague = await teacher()
      await attach(colleague, here)
      expect((await query.forColleague({ teacherId: colleague.id, schoolId: here.id }))?.requests).toHaveLength(2)
      expect(await query.forColleague({ teacherId: (await teacher()).id, schoolId: here.id })).toBeNull()
    }),
  )

  it(
    "pour le demandeur : l'établissement et l'état de sa demande",
    inRollback(async () => {
      const { awa } = await setup()
      expect(await query.statusFor({ teacherId: awa.id })).toEqual({ schoolName: "Lycée Classique d'Abidjan", status: "pending" })
      expect(await query.statusFor({ teacherId: (await teacher()).id })).toBeNull()
    }),
  )

  it(
    "la demande appartient à l'établissement de l'adresse, ou non",
    inRollback(async () => {
      const { here, older, elsewhere } = await setup()
      const isHere = ({ public_id }: { public_id: string }) => query.isInSchool({ publicId: public_id, schoolPublicId: here.public_id })
      expect([await isHere(older), await isHere(elsewhere)]).toEqual([true, false])
    }),
  )
})
