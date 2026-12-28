import type { Actor } from "../../identity/entities/actor.ts"
import type { Failure, Result } from "../../shared/result.ts"

/** Un refus après une écriture traverse la transaction pour l'annuler, puis ressort en Result (rescueAborted). */
export class Aborted extends Error {
  readonly result: Failure

  constructor(result: Failure) {
    super(`écriture annulée : ${result.code}`)
    this.result = result
  }
}

export async function rescueAborted<T>(block: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await block()
  } catch (error) {
    if (error instanceof Aborted) return error.result
    throw error
  }
}

/** L'auteur d'une écriture : la policy a déjà refusé le visiteur. */
export function author(actor: Actor | null): Actor {
  if (actor === null) throw new Error("une écriture sans auteur")
  return actor
}
