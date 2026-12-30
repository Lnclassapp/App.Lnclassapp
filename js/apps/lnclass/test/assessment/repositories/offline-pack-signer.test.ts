import { fixedClock } from "@lnclass/domain/shared/clock"
import { keyGenerator, messageEncryptor } from "@lnclass/rails-compat"
import { expect, test } from "vitest"
import { OfflinePackSigner } from "#server/infrastructure/assessment/repositories/offline-pack-signer.ts"

const ISSUED = new Date("2026-11-12T09:30:15Z")
const DAY = 86_400_000
const keys = keyGenerator("cle-de-test-sans-valeur-pour-les-jetons-hors-ligne")
const signerAt = (days: number) => new OfflinePackSigner({ keys, clock: fixedClock(new Date(ISSUED.getTime() + days * DAY)) })
const CLAIMS = { studentId: 7, exerciseId: 42, digest: "abcdef0123456789", issuedAt: ISSUED }

const signer = signerAt(0)
const forge = (payload: Record<string, string | number>, purpose = "offline_pack") =>
  messageEncryptor(keys.generateKey("offline_pack", 32)).encrypt(payload, { purpose, expiresAt: new Date(ISSUED.getTime() + 365 * DAY) })

test("un jeton signé se vérifie et rend ses quatre champs", async () => {
  expect(await signer.verify({ token: await signer.sign(CLAIMS) })).toEqual(CLAIMS)
})

test("un jeton modifié, vide ou qui n'est pas un texte rend null", async () => {
  const token = await signer.sign(CLAIMS)
  for (const bad of [`${token}x`, "", "  ", null, { student_id: 7 }]) expect(await signer.verify({ token: bad })).toBeNull()
})

test("un jeton authentique mais illisible, incomplet ou d'un autre but rend null et n'est jamais « expiré »", async () => {
  const unreadable = forge({ student_id: 7, exercise_id: 42, digest: "abcdef0123456789", issued_at: "pas une heure", expires_at: "jamais" })
  for (const token of [unreadable, forge({ student_id: 7 }), forge({ student_id: 7 }, "autre")]) {
    expect(await signer.verify({ token })).toBeNull()
    expect(await signerAt(31).isExpired({ token })).toBe(false)
  }
})

test("le jeton est chiffré : ni l'identifiant de l'élève ni celui de l'exercice ne s'y lisent (ADR-0029)", async () => {
  const token = await signer.sign({ ...CLAIMS, studentId: 734_211, exerciseId: 998_877 })
  const readable =
    token
      .split("--")
      .map((part) => Buffer.from(part, "base64").toString("latin1"))
      .join("") + token
  expect(readable).not.toMatch(/734211|998877|abcdef0123456789/)
})

test("un jeton expire après 30 jours ; isExpired le dit, jamais d'un jeton altéré ou valable", async () => {
  const token = await signer.sign(CLAIMS)

  expect(await signerAt(29).verify({ token })).not.toBeNull()
  expect(await signerAt(29).isExpired({ token })).toBe(false)
  expect(await signerAt(31).verify({ token })).toBeNull()
  expect(await signerAt(31).isExpired({ token })).toBe(true)
  expect(await signerAt(31).isExpired({ token: `${token}x` })).toBe(false)
  expect(await signerAt(31).isExpired({ token: null })).toBe(false)
})
