import type { Failure } from "../../shared/result.ts"

/** Levée dans la transaction pour l'annuler : rien ne reste écrit, et le refus remonte. */
export class Rollback extends Error {
  readonly failure: Failure

  constructor(failure: Failure) {
    super("copie non rendue")
    this.failure = failure
  }
}

export async function rolledBack<T>(block: () => Promise<T>): Promise<T | Failure> {
  try {
    return await block()
  } catch (error) {
    if (error instanceof Rollback) return error.failure
    throw error
  }
}
