import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import type { LoginAttemptKind } from "@lnclass/domain/identity/ports/login-attempt-repository-port"
import { expect, it } from "vitest"
import { LoginAttemptRepository } from "#server/infrastructure/identity/repositories/login-attempt-repository.ts"
import { after, count, MINUTE, student, withDatabase } from "./support.ts"

const repository = new LoginAttemptRepository()
const CONTACT = "0101020304"
type Options = { contact?: string; kind?: LoginAttemptKind; userId?: number }
const claim = (minutesAgo: number, { contact = CONTACT, kind = "pin", userId }: Options = {}, isAllowed = (_failures: number) => true) =>
  repository.claim({ contact, userId: userId ?? null, ip: "10.0.0.1", kind, at: after(-minutesAgo * MINUTE), isAllowed })
/** Un essai évalué : réservé comme un échec, puis passé en succès s'il est juste. */
const attempt = async (succeeded: boolean, minutesAgo: number, options: Options = {}) => {
  const { attemptId } = await claim(minutesAgo, options)
  if (succeeded && attemptId !== null) await repository.confirm({ attemptId, userId: options.userId ?? (await student()).id })
}
const failures = (contact = CONTACT, kind: LoginAttemptKind = "pin") => repository.consecutiveFailures({ contact, kind })
const contacts = async () => (await db().selectFrom("login_attempts").select("contact").execute()).map((row) => row.contact)

withDatabase()

it(
  "aucune tentative : zéro échec",
  inRollback(async () => {
    expect(await failures()).toEqual({ count: 0, lastFailedAt: null })
  }),
)

it(
  "les échecs se comptent depuis le dernier succès du numéro, pour un seul type",
  inRollback(async () => {
    await attempt(false, 50)
    await attempt(true, 40)
    await attempt(false, 30)
    await attempt(false, 20)
    await attempt(false, 10, { kind: "second_factor" })
    await attempt(false, 5, { contact: "0509080706" })
    expect(await failures()).toEqual({ count: 2, lastFailedAt: after(-20 * MINUTE) })
  }),
)

it(
  "sans aucun succès, chaque échec compte",
  inRollback(async () => {
    await attempt(false, 30)
    await attempt(false, 20)
    expect((await failures()).count).toBe(2)
  }),
)

it(
  "un numéro brut est coupé à la taille de la colonne",
  inRollback(async () => {
    await attempt(false, 1, { contact: "x".repeat(40) })
    expect(await contacts()).toEqual(["x".repeat(20)])
    expect((await failures("x".repeat(40))).count).toBe(1)
  }),
)

it(
  "claim compte les échecs d'avant et réserve l'essai, ou n'écrit rien si l'essai est refusé",
  inRollback(async () => {
    const isAllowed = (failures: number) => failures < 1
    expect(await claim(365 * 24 * 60, {}, isAllowed)).toEqual({ attemptId: expect.any(Number), failures: 0 })
    // Un an après, l'échec compte encore : seul un succès ou une récupération le lève.
    expect(await claim(0, {}, isAllowed)).toEqual({ attemptId: null, failures: 1 })
    expect(await count("login_attempts")).toBe(1)
  }),
)

it(
  "confirm fait de l'essai un succès du compte ; release l'efface",
  inRollback(async () => {
    const userId = (await student()).id
    const [first, second] = [await claim(3), await claim(2)]
    expect(await repository.release({ attemptId: first.attemptId as number })).toBe(true)
    expect(await repository.confirm({ attemptId: second.attemptId as number, userId })).toBe(true)
    expect(await db().selectFrom("login_attempts").select(["succeeded", "user_id"]).execute()).toEqual([
      { succeeded: true, user_id: userId },
    ])
    expect((await failures()).count).toBe(0)
  }),
)

it(
  "un type inconnu est refusé",
  inRollback(async () => {
    await expect(attempt(false, 1, { kind: "sms" as LoginAttemptKind })).rejects.toThrow(RangeError)
  }),
)

it(
  "clearFailures lève le verrou de tous les types",
  inRollback(async () => {
    await attempt(false, 3)
    await attempt(false, 2, { kind: "second_factor" })
    await attempt(true, 1)
    await attempt(false, 4, { contact: "0909090909" })
    expect(await repository.clearFailures({ contact: CONTACT })).toBe(2)
    expect((await failures(CONTACT, "second_factor")).count).toBe(0)
    // Se connecter ne lève jamais le verrou d'un autre numéro.
    expect((await failures("0909090909")).count).toBe(1)
    expect(await count("login_attempts")).toBe(2)
  }),
)

it(
  "destroyAllFor retire les tentatives du compte et de son numéro, et rien d'autre (ADR-0036 §4)",
  inRollback(async () => {
    const userId = (await student()).id
    await attempt(true, 0, { userId })
    await attempt(false, 0, { userId, contact: "0909090909" })
    await attempt(false, 5)
    await attempt(false, 5, { contact: "0505050505" })
    expect(await repository.destroyAllFor({ userId, contact: CONTACT })).toBe(3)
    expect(await contacts()).toEqual(["0505050505"])
    expect(await repository.destroyAllFor({ userId: userId + 1, contact: null })).toBe(0)
  }),
)
