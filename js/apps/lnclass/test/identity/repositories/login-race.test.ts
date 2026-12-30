import { db } from "@lnclass/db"
import { CredentialsInput } from "@lnclass/domain/identity/dtos/credentials-input"
import { SecondFactorCodeInput } from "@lnclass/domain/identity/dtos/second-factor-code-input"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import { SessionState } from "@lnclass/domain/identity/entities/session-state"
import { SecondFactorPolicy } from "@lnclass/domain/identity/policies/second-factor-policy"
import { UpdateSelfPolicy } from "@lnclass/domain/identity/policies/update-self-policy"
import type { SecondFactorRepositoryPort } from "@lnclass/domain/identity/ports/second-factor-repository-port"
import { Authenticate } from "@lnclass/domain/identity/use-cases/authenticate"
import { VerifyOwnPin } from "@lnclass/domain/identity/use-cases/verify-own-pin"
import { VerifySecondFactor } from "@lnclass/domain/identity/use-cases/verify-second-factor"
import { fixedClock } from "@lnclass/domain/shared/clock"
import type { Result } from "@lnclass/domain/shared/result"
import { expect, it } from "vitest"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { LoginAttemptRepository } from "#server/infrastructure/identity/repositories/login-attempt-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { AT, person, withDatabase } from "./support.ts"

// Sans transaction de test : chaque envoi a sa connexion, comme en ligne.
withDatabase()

const SENT = 20
const [PIN, WRONG_PIN] = ["2468", "1357"]
const users = new UserRepository()
const shared = {
  users,
  loginAttempts: new LoginAttemptRepository(),
  sessions: new SessionRepository(),
  auditLog: new AuditLogRepository(),
  digestKey: "key",
  clock: fixedClock(AT),
}

/** Des envois simultanés, chacun d'une autre adresse : la limite par adresse ne voit rien. */
const together = <T>(send: (ip: string) => Promise<Result<T>>) =>
  Promise.all(Array.from({ length: SENT }, async (_, index) => send(`10.0.0.${index + 1}`)))
const refusals = (results: Result<unknown>[], code: string) => results.filter((result) => !result.ok && result.code === code).length
const attempts = (contact: string) =>
  db().selectFrom("login_attempts").select(["succeeded", "kind"]).where("contact", "=", contact).execute()
const lockings = async (userId: number) =>
  (await db().selectFrom("audit_events").select("id").where("action", "=", "login.locked").where("subject_id", "=", userId).execute())
    .length

const signIn = (contact: string, pin: string, ip: string) =>
  new Authenticate(shared).call({ dto: new CredentialsInput({ contact, pin, ip }) })

it("connexion : de vingt codes faux envoyés ensemble, cinq sont essayés, et le bon code trouve ensuite le verrou", async () => {
  const contact = "0701020301"
  const { id } = await person("student", { contact, pin: PIN })
  const results = await together((ip) => signIn(contact, WRONG_PIN, ip))

  expect([refusals(results, "invalid"), refusals(results, "locked")]).toEqual([5, SENT - 5])
  expect(await attempts(contact)).toEqual(Array.from({ length: 5 }, () => ({ succeeded: false, kind: "pin" })))
  expect(await lockings(id)).toBe(1)
  expect(refusals([await signIn(contact, PIN, "10.0.1.1")], "locked")).toBe(1)
})

it("connexion : un numéro sans compte se verrouille aussi", async () => {
  const results = await together((ip) => signIn("0701020302", WRONG_PIN, ip))
  expect([refusals(results, "invalid"), refusals(results, "locked")]).toEqual([5, SENT - 5])
})

it("connexion : un succès après quatre échecs remet le compteur à zéro", async () => {
  const contact = "0701020303"
  await person("student", { contact, pin: PIN })
  for (let index = 0; index < 4; index++) await signIn(contact, WRONG_PIN, "10.0.0.1")
  expect((await signIn(contact, PIN, "10.0.0.1")).ok).toBe(true)
  expect((await shared.loginAttempts.consecutiveFailures({ contact, kind: "pin" })).count).toBe(0)
})

it("code revérifié par son propriétaire : cinq essais, sur le compteur de la connexion", async () => {
  const contact = "0701020304"
  const { id } = await person("student", { contact, pin: PIN })
  const user = await users.find({ id })
  if (!user) throw new Error("compte introuvable")
  const useCase = new VerifyOwnPin({ ...shared, policy: new UpdateSelfPolicy() })
  const actor = new Actor({ userId: id, role: "student" })
  const results = await together((ip) => useCase.call({ actor, user, pin: WRONG_PIN, ip }))

  // Le cinquième échec répond déjà « verrouillé » : l'écran ferme la session.
  expect([refusals(results, "invalid"), refusals(results, "locked")]).toEqual([4, SENT - 4])
  expect(await attempts(contact)).toHaveLength(5)
  expect(refusals([await signIn(contact, PIN, "10.0.1.1")], "locked")).toBe(1)
})

it("second facteur : cinq codes essayés sur vingt envoyés ensemble", async () => {
  const contact = "0701020305"
  const { id } = await person("team", { contact, pin: PIN, team_role: "admin" })
  let tried = 0
  const secondFactors = {
    verifyCode: async () => {
      tried++
      return null
    },
  } as Partial<SecondFactorRepositoryPort> as SecondFactorRepositoryPort
  const useCase = new VerifySecondFactor({ ...shared, secondFactors, policy: new SecondFactorPolicy() })
  const session = new SessionState({
    id: 1,
    userId: id,
    role: "team",
    createdAt: AT,
    lastSeenAt: AT,
    secondFactorVerifiedAt: null,
    secondFactorConfirmed: true,
  })
  const results = await together((ip) => useCase.call({ session, dto: new SecondFactorCodeInput({ code: "123456" }), ip }))

  expect([refusals(results, "invalid"), refusals(results, "locked"), tried]).toEqual([5, SENT - 5, 5])
  expect(await attempts(contact)).toEqual(Array.from({ length: 5 }, () => ({ succeeded: false, kind: "second_factor" })))
  expect(await lockings(id)).toBe(1)
})
