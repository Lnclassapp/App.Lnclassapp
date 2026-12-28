import { expect, test } from "vitest"
import { InboxItem, type InboxItemKind } from "../../../src/analytics/entities/inbox-item.ts"

const HOUR = 3_600_000
const NOW = new Date("2026-12-09T10:00:00Z")
const build = (hoursAgo = 72, kind: InboxItemKind = "study_room_report") =>
  new InboxItem({ kind, reference: "srp_abc", account: "Aya K.", since: new Date(NOW.getTime() - hoursAgo * HOUR) })

test("les sortes sont les trois choses que l'équipe traite", () => {
  expect(InboxItem.KINDS).toEqual(["study_room_report", "pending_teacher", "deletion_request"])
})

test("une ligne garde sa sorte, sa référence, son compte et sa date", () => {
  expect(build()).toMatchObject({
    kind: "study_room_report",
    reference: "srp_abc",
    account: "Aya K.",
    since: new Date("2026-12-06T10:00:00Z"),
  })
})

test("une sorte hors liste est refusée", () => {
  expect(() => build(1, "other" as InboxItemKind)).toThrow(/other/)
})

test("l'ancienneté se compte en jours entiers, jamais négative", () => {
  expect([72, 23, -24].map((hours) => build(hours).ageDays(NOW))).toEqual([3, 0, 0])
})

test("les lignes vont de la plus ancienne à la plus récente", () => {
  const [old, recent] = [build(216), build(24)]
  expect(InboxItem.oldestFirst([recent, old])).toEqual([old, recent])
})
