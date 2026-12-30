import { expect, test } from "vitest"
import { PushApproval } from "../../../src/communication/entities/push-approval.ts"
import { PushCandidate } from "../../../src/communication/entities/push-candidate.ts"
import { PushMotive } from "../../../src/communication/entities/push-motive.ts"
import { PushMotiveSetting } from "../../../src/communication/entities/push-motive-setting.ts"
import { PushSubscription } from "../../../src/communication/entities/push-subscription.ts"

const ORDER = ["quiz_prep", "assignment_due", "assignment_new", "announcement", "unfinished", "result", "inactive", "teacher_assignment"]

test("la priorité : interro, devoir, nouveaux exercices, annonce, commencé, résultat, inactif, puis l'enseignant ; le rang la suit", () => {
  expect(PushMotive.PRIORITY).toEqual(ORDER)
  expect([...PushMotive.ALL].sort()).toEqual([...ORDER].sort())
  expect(ORDER.map(PushMotive.rank)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
})

test("chaque motif a sa case ; trois événements, cinq rappels ; l'annonce ne se validait pas", () => {
  expect(PushMotive.AUTOMATABLE).toEqual(ORDER)
  expect([PushMotive.isAutomatable("inactive"), PushMotive.isAutomatable("promo")]).toEqual([true, false])
  expect(PushMotive.EVENTS).toEqual(["assignment_new", "announcement", "result"])
  expect(PushMotive.PLANNABLE).toEqual(ORDER.filter((motive) => !["announcement", "teacher_assignment"].includes(motive)))
  expect(PushMotive.REMINDERS).toEqual(["quiz_prep", "assignment_due", "unfinished", "inactive", "teacher_assignment"])
  expect([PushMotive.isEvent("result"), PushMotive.isEvent("assignment_due")]).toEqual([true, false])
})

test("un seul motif s'adresse à l'enseignant, les autres à l'élève", () => {
  expect(ORDER.filter((motive) => PushMotive.audienceOf(motive) === "teacher")).toEqual(["teacher_assignment"])
  expect(PushMotive.audienceOf("result")).toBe("student")
})

test("un motif inconnu lève", () => {
  expect(() => PushMotive.rank("promo")).toThrow("promo")
  expect([PushMotive.isValid("promo"), PushMotive.isValid("result")]).toEqual([false, true])
})

const candidate = (fields: { motive?: string; validUntil?: Date } = {}) =>
  new PushCandidate({ userId: 1, motive: "inactive", objectKey: "inactive:2026-11-13:3", url: "/", ...fields })

test("un candidat valide connaît sa priorité ; un motif inconnu est refusé", () => {
  expect(candidate().priority).toBe(6)
  expect(candidate().variables).toEqual({})
  expect(() => candidate({ motive: "promo" })).toThrow("promo")
})

test("un candidat expire à validUntil, jamais sans", () => {
  const now = new Date("2026-11-16T12:00:00Z")
  expect(candidate().isExpired(now)).toBe(false)
  expect(candidate({ validUntil: new Date(now.getTime() + 60_000) }).isExpired(now)).toBe(false)
  expect(candidate({ validUntil: now }).isExpired(now)).toBe(true)
})

test("un réglage ne porte que le motif, la case et son auteur ; un motif inconnu est refusé", () => {
  const setting = (motive: string) =>
    new PushMotiveSetting({ motive, automatic: true, updatedById: 4, updatedAt: new Date("2026-11-25T09:00:00Z") })
  expect(setting("assignment_due")).toEqual(expect.objectContaining({ motive: "assignment_due", automatic: true, updatedById: 4 }))
  expect(setting("inactive").automatic).toBe(true)
  expect(() => setting("promo")).toThrow("promo")
})

test("une validation garde le jour, le motif, l'auteur et le nombre d'élèves ; ni annonce, ni rappel de l'enseignant, ni motif inconnu", () => {
  const approval = (motive: string) =>
    new PushApproval({ onDate: "2026-11-25", motive, approvedById: 4, approvedAt: new Date("2026-11-25T10:00:00Z"), recipientsCount: 42 })
  expect(approval("inactive")).toMatchObject({ id: null, onDate: "2026-11-25", motive: "inactive", approvedById: 4, recipientsCount: 42 })
  expect(() => approval("announcement")).toThrow("announcement")
  expect(() => approval("teacher_assignment")).toThrow("teacher_assignment")
  expect(() => approval("promo")).toThrow("promo")
})

test("un abonnement ne porte que l'adresse et deux clés", () => {
  const subscription = new PushSubscription({ userId: 1, endpoint: "https://push.example.test/x", p256dh: "k", auth: "a" })
  expect(subscription).toMatchObject({ id: null, sessionId: null, lastSuccessAt: null, failureCount: 0 })
})
