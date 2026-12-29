import { expect, test } from "vitest"
import { countedAttempt } from "../../../src/identity/use-cases/counted-attempt.ts"
import { fakeAttempts, outcomes } from "../fakes.ts"

const AT = new Date("2026-09-27T12:00:00Z")
const ATTEMPT = { contact: "0701020304", userId: null, ip: "1.2.3.4", kind: "pin", at: AT } as const

test("l'essai est déjà compté comme un échec pendant que le code est évalué, puis devient un succès", async () => {
  const attempts = fakeAttempts(4)
  const seen: boolean[][] = []
  const result = await countedAttempt(attempts, ATTEMPT, async () => {
    seen.push(outcomes(attempts))
    return { id: 3 }
  })
  expect(seen).toEqual([[false]])
  expect(result).toEqual({ refusal: null, passed: { id: 3 }, failures: 5 })
  expect(attempts.rows()).toEqual([{ ...ATTEMPT, userId: 3, succeeded: true }])
})

test("vingt codes faux envoyés ensemble : cinq sont évalués, les autres sont verrouillés", async () => {
  const attempts = fakeAttempts()
  let evaluated = 0
  const results = await Promise.all(
    Array.from({ length: 20 }, () =>
      countedAttempt(attempts, ATTEMPT, async () => {
        evaluated++
        return null
      }),
    ),
  )
  expect(evaluated).toBe(5)
  expect(results.filter(({ refusal }) => refusal?.code === "locked")).toHaveLength(15)
})

test("une panne pendant l'évaluation ne compte pas comme un code faux, et remonte", async () => {
  const attempts = fakeAttempts(4)
  const broken = countedAttempt(attempts, ATTEMPT, () => Promise.reject(new Error("base coupée")))
  await expect(broken).rejects.toThrow("base coupée")
  expect(outcomes(attempts)).toEqual([])
  expect((await countedAttempt(attempts, ATTEMPT, async () => null)).refusal).toBeNull()
})
