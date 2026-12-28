import { expect, test } from "vitest"
import { DeletionRequest } from "../../../src/identity/entities/deletion-request.ts"
import { addDays } from "../../../src/shared/calendar-date.ts"

// ADR-0036, amendement (2) : échéance 30 jours après la réception ; ambre à 5 jours ou moins ; en retard au-delà.
const RECEIVED = "2026-09-01"

test("la demande est due 30 jours après sa réception", () => {
  const request = new DeletionRequest({ id: 1, userId: 2, requestedOn: RECEIVED, status: "pending" })
  expect(request.dueOn).toBe("2026-10-01")
  expect(request.stage("2026-09-26")).toBe("soon")
  expect(request.isPending).toBe(true)
  expect(request.with({ status: "processed" })).toMatchObject({ id: 1, userId: 2, requestedOn: RECEIVED, isPending: false })
})

test("à temps jusqu'au 24e jour, bientôt du 25e au 30e, en retard à partir du 31e", () => {
  const stage = (day: number) => DeletionRequest.stage({ requestedOn: RECEIVED, today: addDays(RECEIVED, day) })
  expect([0, 24, 25, 30, 31, 60].map(stage)).toEqual(["on_time", "on_time", "soon", "soon", "late", "late"])
})
