import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { PendingDeletionRequestsQuery } from "#server/infrastructure/identity/queries/pending-deletion-requests-query.ts"
import { defined, person, student, withDatabase } from "./support.ts"

withDatabase()
const query = new PendingDeletionRequestsQuery()

async function requestFor(who: { id: number }, requested_on: string, status = "pending") {
  const admin = await person("team")
  await create("account_deletion_requests", {
    user_id: who.id,
    requested_on,
    status,
    recorded_by_id: admin.id,
    ...(status === "pending" ? {} : { closed_at: new Date(), closed_by_id: admin.id }),
  })
}

describe("PendingDeletionRequestsQuery", () => {
  it(
    "aucune demande en attente : liste vide, pas de résumé",
    inRollback(async () => {
      await requestFor(await student(), "2026-09-01", "processed")
      await requestFor(await student(), "2026-09-02", "cancelled")
      expect(await query.call()).toEqual([])
      expect(await query.summary()).toBeNull()
    }),
  )

  it(
    "les demandes en attente, la plus proche échéance d'abord, avec le compte à ouvrir",
    inRollback(async () => {
      const awa = await student({ first_name: "Awa", last_name: "Koné" })
      const yao = await student({ first_name: "Yao", last_name: "Brou" })
      await requestFor(awa, "2026-09-20")
      await requestFor(yao, "2026-09-03")
      await requestFor(await student(), "2026-08-01", "cancelled")

      const rows = await query.call()

      expect(rows).toEqual([
        { publicId: yao.public_id, displayName: "Yao Brou", contact: yao.contact, requestedOn: "2026-09-03" },
        { publicId: awa.public_id, displayName: "Awa Koné", contact: awa.contact, requestedOn: "2026-09-20" },
      ])
      expect(rows.map(({ dueOn }) => dueOn)).toEqual(["2026-10-03", "2026-10-20"])
      expect(rows.map((row) => row.stage("2026-09-30"))).toEqual(["soon", "on_time"])
    }),
  )

  it(
    "le résumé compte les demandes et donne la plus proche échéance",
    inRollback(async () => {
      await requestFor(await student(), "2026-09-20")
      await requestFor(await student(), "2026-09-01")
      await requestFor(await student(), "2026-08-01", "processed")

      const summary = defined(await query.summary())

      expect([summary.count, summary.requestedOn, summary.dueOn]).toEqual([2, "2026-09-01", "2026-10-01"])
      expect(["2026-09-25", "2026-09-26", "2026-10-02"].map((today) => summary.stage(today))).toEqual(["on_time", "soon", "late"])
    }),
  )
})
