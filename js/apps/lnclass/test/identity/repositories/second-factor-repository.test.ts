import { db, isUniqueViolation } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { activeRecordEncryption } from "@lnclass/rails-compat"
import { describe, expect, it } from "vitest"
import { SecondFactorRepository } from "#server/infrastructure/identity/repositories/second-factor-repository.ts"
import { randomTotpSecret, totpCode, totpStep } from "#server/infrastructure/identity/repositories/totp.ts"
import { AT, after, person, withDatabase } from "./support.ts"

const cipher = activeRecordEncryption({
  primaryKey: "test-primary-key-lnclass-000000000",
  deterministicKey: "test-deterministic-key-lnclass-000",
  keyDerivationSalt: "test-key-derivation-salt-lnclass-0",
}).randomized
const repository = new SecondFactorRepository({ cipher, environment: "test" })
const codeAt = (secret: string, seconds: number) => totpCode(secret, totpStep(after(seconds * 1000)))
const verify = (userId: number, code: string) => repository.verifyCode({ userId, code, now: AT })
const enroll = (userId: number, label = "x") => repository.beginEnrollment({ userId, label })
const secrets = async (userId: number) =>
  (await db().selectFrom("totp_credentials").select("secret").where("user_id", "=", userId).execute()).map((row) =>
    cipher.decrypt(row.secret),
  )
const backupCodes = async (userId: number) =>
  (await db().selectFrom("backup_codes").select("code_digest").where("user_id", "=", userId).orderBy("code_digest").execute()).map(
    (row) => row.code_digest,
  )
const confirmedMember = async () => {
  const member = await person("team")
  await create("totp_credentials", { user_id: member.id, secret: cipher.encrypt(randomTotpSecret()), confirmed_at: AT })
  return member
}

withDatabase()

describe("TOTP", () => {
  // Vecteurs de la RFC 6238 (SHA-1), ramenés à 6 chiffres.
  it.each([
    [59, "287082"],
    [1_111_111_109, "081804"],
    [1_234_567_890, "005924"],
    [20_000_000_000, "353130"],
  ])("RFC 6238 à %d s : %s", (seconds, code) => {
    expect(totpCode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", totpStep(new Date(seconds * 1000)))).toBe(code)
  })
})

describe("SecondFactorRepository", () => {
  it(
    "sans secret : ni état, ni code accepté",
    inRollback(async () => {
      const { id: userId } = await person("team")
      expect(await repository.stateFor({ userId })).toBeNull()
      expect(await verify(userId, "123456")).toBeNull()
    }),
  )

  it(
    "beginEnrollment garde un secret chiffré et rend son adresse otpauth",
    inRollback(async () => {
      const { id: userId } = await person("team")
      const { secret, provisioningUri } = await enroll(userId, "0701020304")
      const stored = await db().selectFrom("totp_credentials").select("secret").where("user_id", "=", userId).executeTakeFirstOrThrow()
      expect(stored.secret).not.toContain(secret)
      expect(await secrets(userId)).toEqual([secret])
      expect(secret).toMatch(/^[A-Z2-7]{32}$/)
      expect(provisioningUri).toBe(`otpauth://totp/Lnclass%20%28test%29:0701020304?secret=${secret}&issuer=Lnclass%20%28test%29`)
      expect(await repository.stateFor({ userId })).toEqual({ confirmed: false, backupCodesLeft: 0 })
    }),
  )

  it.each([
    ["Develop", "Lnclass (Develop)"],
    ["production", "Lnclass"],
    ["Production", "Lnclass"],
    ["test", "Lnclass (test)"],
    ["pr:42", "Lnclass (pr42)"],
  ])("l'environnement « %s » donne l'émetteur « %s », et le libellé du compte", async (environment, issuer) => {
    await inRollback(async () => {
      const { id: userId } = await person("team")
      const named = new SecondFactorRepository({ cipher, environment })
      const uri = new URL((await named.beginEnrollment({ userId, label: "0701020304" })).provisioningUri)
      expect(uri.searchParams.get("issuer")).toBe(issuer)
      expect(uri.href.split("?")[0]?.split("/").at(-1)?.split(":").map(decodeURIComponent)).toEqual([issuer, "0701020304"])
    })()
  })

  it(
    "beginEnrollment garde le secret non confirmé ; après reset, il en tire un neuf",
    inRollback(async () => {
      const { id: userId } = await person("team")
      const first = await enroll(userId)
      expect(await enroll(userId)).toEqual(first)
      expect(await secrets(userId)).toEqual([first.secret])
      await repository.reset({ userId })
      expect((await enroll(userId)).secret).not.toBe(first.secret)
    }),
  )

  it(
    "deux activations simultanées partagent le secret écrit le premier",
    inRollback(async () => {
      const { id: userId } = await person("team")
      const writtenFirst = randomTotpSecret()
      await create("totp_credentials", { user_id: userId, secret: cipher.encrypt(writtenFirst), confirmed_at: null })
      // La première lecture passe avant l'insertion de l'autre requête : elle ne voit rien, puis l'insertion la heurte.
      class LateReader extends SecondFactorRepository {
        lookups = 0
        protected override async unconfirmedSecret(id: number) {
          return ++this.lookups === 1 ? null : super.unconfirmedSecret(id)
        }
      }
      const late = new LateReader({ cipher, environment: "test" })
      expect((await late.beginEnrollment({ userId, label: "x" })).secret).toBe(writtenFirst)
      expect(await secrets(userId)).toEqual([writtenFirst])
    }),
  )

  it(
    "un secret confirmé n'est jamais remplacé",
    inRollback(async () => {
      const member = await confirmedMember()
      const kept = await secrets(member.id)
      await expect(enroll(member.id)).rejects.toSatisfy(isUniqueViolation)
      expect(await secrets(member.id)).toEqual(kept)
    }),
  )

  it(
    "verifyCode accepte un pas de décalage et refuse un code rejoué",
    inRollback(async () => {
      const { id: userId } = await person("team")
      const { secret } = await enroll(userId)
      const step = totpStep(AT) - 1
      expect(await verify(userId, codeAt(secret, -30))).toBe(step)
      expect(await verify(userId, codeAt(secret, -30))).toBeNull()
      expect(await verify(userId, codeAt(secret, 0))).toBe(step + 1)
    }),
  )

  it(
    "verifyCode refuse un pas plus ancien et un code hors fenêtre",
    inRollback(async () => {
      const { id: userId } = await person("team")
      const { secret } = await enroll(userId)
      expect(await verify(userId, codeAt(secret, -120))).toBeNull()
      expect(await verify(userId, codeAt(secret, 30))).toBe(totpStep(AT) + 1)
      expect(await verify(userId, codeAt(secret, 0))).toBeNull()
    }),
  )

  it(
    "confirm active le facteur et remplace les codes de secours, de ce compte seul",
    inRollback(async () => {
      const [{ id: userId }, { id: colleague }] = [await person("team"), await person("team")]
      for (const id of [userId, colleague]) await enroll(id)
      await create("backup_codes", { user_id: colleague, code_digest: "collègue" })
      await create("backup_codes", { user_id: userId, code_digest: "ancien" })
      expect(await repository.confirm({ userId, backupCodeDigests: ["a", "b", "c"], at: AT })).toBe(true)
      expect(await repository.stateFor({ userId })).toEqual({ confirmed: true, backupCodesLeft: 3 })
      expect(await backupCodes(userId)).toEqual(["a", "b", "c"])
      expect(await repository.stateFor({ userId: colleague })).toEqual({ confirmed: false, backupCodesLeft: 1 })
      expect(await backupCodes(colleague)).toEqual(["collègue"])
    }),
  )

  it(
    "un code de secours sert une fois, à son compte",
    inRollback(async () => {
      const { id: userId } = await person("team")
      await enroll(userId)
      await repository.confirm({ userId, backupCodeDigests: ["a", "b"], at: AT })
      expect(await repository.consumeBackupCode({ userId, codeDigest: "a", at: AT })).toBe(true)
      expect(await repository.consumeBackupCode({ userId, codeDigest: "a", at: AT })).toBe(false)
      expect(await repository.consumeBackupCode({ userId: (await person("team")).id, codeDigest: "b", at: AT })).toBe(false)
      expect(await repository.stateFor({ userId })).toEqual({ confirmed: true, backupCodesLeft: 1 })
    }),
  )

  it(
    "reset retire le secret et les codes",
    inRollback(async () => {
      const { id: userId } = await confirmedMember()
      await create("backup_codes", { user_id: userId })
      expect(await repository.reset({ userId })).toBe(true)
      expect(await repository.stateFor({ userId })).toBeNull()
      expect(await backupCodes(userId)).toEqual([])
    }),
  )
})
