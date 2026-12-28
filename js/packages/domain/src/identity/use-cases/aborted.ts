import type { Failure, Result } from "../../shared/result.ts"

/** Un refus après la création du compte traverse la transaction pour l'annuler, puis ressort en Result (abortable). */
export class Aborted extends Error {
  readonly result: Failure

  constructor(result: Failure) {
    super(`écriture annulée : ${result.code}`)
    this.name = "Aborted"
    this.result = result
  }
}

export async function abortable<T>(block: () => Promise<T>): Promise<T | Failure> {
  try {
    return await block()
  } catch (error) {
    if (error instanceof Aborted) return error.result
    throw error
  }
}

/** La valeur d'une écriture réussie ; un refus annule la transaction. */
export function written<T>(result: Result<T>): T {
  if (!result.ok) throw new Aborted(result)
  return result.value
}
