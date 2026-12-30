import { create } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { SchoolStaffQuery } from "#server/infrastructure/school/queries/school-staff-query.ts"
import { DAY, database, daysAgo, direction, hoursAgo, inRollback, school } from "./support.ts"

database()

const query = new SchoolStaffQuery()
const NOW = new Date("2026-10-04T12:00:00Z")
const ids = (rows: { publicId: string }[]) => rows.map(({ publicId }) => publicId)

describe("SchoolStaffQuery", () => {
  it(
    "activeFor : les directions actives, de la plus ancienne à la plus récente, avec leur arrivée",
    inRollback(async () => {
      const here = await school()
      const at = daysAgo(10, NOW)
      const aya = await direction(here, { joined_via: "code", created_at: daysAgo(2, NOW) })
      const kofi = await direction(here, { created_at: at }, { first_name: "Kofi", last_name: "Yao" })
      await direction(here, { archived_at: NOW })
      await direction(await school())
      const rows = await query.activeFor({ schoolId: here.id })
      expect(ids(rows)).toEqual([kofi.public_id, aya.public_id])
      const row = { userId: kofi.id, publicId: kofi.public_id, name: "Kofi Yao" }
      expect(rows[0]).toEqual({ ...row, joinedVia: "invitation", joinedAt: at, position: "deputy" })
      expect(rows[1]?.joinedVia).toBe("code")
    }),
  )

  it(
    "byCodeCount : les directions actives arrivées par le code",
    inRollback(async () => {
      const here = await school()
      for (const staff of [{ joined_via: "code" }, { joined_via: "code" }, { joined_via: "code", archived_at: NOW }, {}]) {
        await direction(here, staff)
      }
      expect(await query.byCodeCount({ schoolId: here.id })).toBe(2)
    }),
  )

  it(
    "recentArrivals : depuis une date, sauf la personne qui lit, la plus récente d'abord, trois au plus",
    inRollback(async () => {
      const here = await school()
      const reader = await direction(here, { created_at: hoursAgo(1, NOW) })
      const arrivals = []
      for (const hours of [2, 3, 4, 5]) arrivals.push(await direction(here, { created_at: hoursAgo(hours, NOW) }))
      await direction(here, { created_at: daysAgo(8, NOW) })
      await direction(here, { created_at: hoursAgo(1, NOW), archived_at: NOW })
      const read = (limit?: number) =>
        query.recentArrivals({ schoolId: here.id, since: daysAgo(7, NOW), exceptUserId: reader.id, ...(limit ? { limit } : {}) })
      expect(ids(await read())).toEqual(arrivals.slice(0, 3).map((user) => user.public_id))
      expect(await read(10)).toHaveLength(4)
    }),
  )

  it(
    "archived : les directions retirées, avec établissement, auteur et date de suppression, la plus récente d'abord",
    inRollback(async () => {
      const here = await school()
      const author = await create("users", { role: "team", first_name: "Awa", last_name: "Traoré" })
      const archived_at = daysAgo(2, NOW)
      const old = await direction(here, { archived_at, archived_by_id: author.id }, { first_name: "Old", last_name: "One", gender: "male" })
      const recent = await direction(await school(), { archived_at: NOW, archived_by_id: author.id })
      await direction(here)
      expect(ids(await query.archived())).toEqual([recent.public_id, old.public_id])
      expect(await query.archived({ schoolId: here.id })).toEqual([
        {
          publicId: old.public_id,
          name: "Old One",
          schoolPublicId: here.public_id,
          schoolName: here.name,
          archivedByName: "Awa Traoré",
          archivedAt: archived_at,
          joinedVia: "invitation",
          gender: "male",
          deletionDueAt: new Date(archived_at.getTime() + 30 * DAY),
        },
      ])
    }),
  )
})
