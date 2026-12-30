import { type Failure, failure } from "../../shared/result.ts"
import { Lockout } from "../entities/lockout.ts"
import type { LoginAttempt, LoginAttemptRepositoryPort } from "../ports/login-attempt-repository-port.ts"

type Evaluated<T> =
  | { readonly refusal: Failure }
  /** passed : null si le code est faux ; failures : les échecs du contact, cet essai compris. */
  | { readonly refusal: null; readonly passed: T | null; readonly failures: number }

/** Le refus « locked » de ce nombre d'échecs ; null si un essai reste permis. */
export function lockedAfter(failures: number): Failure | null {
  const retryAfter = Lockout.retryAfter({ failures })
  return retryAfter ? failure("locked", { retry_after: [retryAfter] }) : null
}

/**
 * Un essai de code, compté AVANT d'être évalué : il s'écrit d'abord comme un échec, puis devient un succès. Des envois simultanés
 * ne lisent donc pas tous « 0 échec », et aucune connexion à la base n'est tenue pendant le calcul du code.
 * evaluate rend le compte reconnu, ou null.
 */
export async function countedAttempt<T extends { readonly id: number }>(
  loginAttempts: LoginAttemptRepositoryPort,
  attempt: LoginAttempt,
  evaluate: () => Promise<T | null>,
): Promise<Evaluated<T>> {
  const claimed = await loginAttempts.claim({ ...attempt, isAllowed: (failures) => lockedAfter(failures) === null })
  if (claimed.attemptId === null) return { refusal: lockedAfter(claimed.failures) ?? failure("locked") }

  const { attemptId } = claimed
  let passed: T | null
  try {
    passed = await evaluate()
  } catch (error) {
    // Une panne n'est pas un code faux : l'essai n'a pas eu lieu.
    await loginAttempts.release({ attemptId })
    throw error
  }
  if (passed) await loginAttempts.confirm({ attemptId, userId: passed.id })
  return { refusal: null, passed, failures: claimed.failures + 1 }
}
