import { expect, test } from "vitest"
import { UserInterview } from "../../../src/analytics/entities/user-interview.ts"

const AT = new Date("2026-12-10T09:00:00Z")
const FIRST = new Date("2026-12-01T00:00:00Z")
const NEXT = new Date("2026-12-02T00:00:00Z")
const blank = new UserInterview({ userId: 7 })

test("un nouveau suivi est dans l'état none", () => {
  expect(blank.state).toBe("none")
})

test("contact pose la date, l'auteur et l'état, sans toucher l'original", () => {
  expect(blank.contact({ at: AT, by: 3 })).toMatchObject({ state: "contacted", contactedAt: AT, updatedById: 3, updatedAt: AT })
  expect(blank.state).toBe("none")
})

test("interview pose aussi la date de contact si elle manque", () => {
  expect(blank.interview({ at: AT, by: 3 })).toMatchObject({ state: "interviewed", interviewedAt: AT, contactedAt: AT })
})

test("une date déjà posée n'est jamais réécrite", () => {
  const done = blank.contact({ at: FIRST, by: 3 }).interview({ at: NEXT, by: 4 })
  expect(done.contact({ at: AT, by: 5 }).interview({ at: AT, by: 5 })).toMatchObject({
    contactedAt: FIRST,
    interviewedAt: NEXT,
    updatedById: 5,
  })
})

test("interview garde une date de contact antérieure", () => {
  const done = blank.contact({ at: FIRST, by: 3 }).interview({ at: AT, by: 3 })
  expect(done).toMatchObject({ contactedAt: FIRST, interviewedAt: AT })
})

test("writeNotes rend le suivi à jour", () => {
  expect(blank.writeNotes("Très motivé", { at: AT, by: 3 })).toMatchObject({ ok: true, value: { notes: "Très motivé", updatedById: 3 } })
})

test("writeNotes accepte 2000 caractères et en refuse 2001", () => {
  expect(blank.writeNotes("a".repeat(2000), { at: AT, by: 3 }).ok).toBe(true)
  expect(blank.writeNotes("a".repeat(2001), { at: AT, by: 3 })).toEqual({ ok: false, code: "invalid", errors: { notes: ["too_long"] } })
})
