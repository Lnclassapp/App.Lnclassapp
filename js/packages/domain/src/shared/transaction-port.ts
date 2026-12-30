import type { Result } from "./result.ts"

/** Contrat de transaction d'un use case qui écrit dans plusieurs tables (ADR-0026, 0039, 0096). */
export interface TransactionPort {
  /** Exécute le bloc dans une transaction ; une exception annule tout et remonte. Imbriquée, elle rejoint celle qui l'entoure. */
  call<T>(block: () => Promise<T>): Promise<T>
  /** Une écriture refusée par la base annule le bloc et rend conflict { base: ["write_failed"] }. */
  attempt<T>(block: () => Promise<T>): Promise<Result<T>>
  /** Comme attempt ; errors.cause : ["collision"] (valeur déjà prise) ou ["other"], errors.exception : le nom de l'erreur en Rails, errors.constraint quand la base la nomme. */
  attemptWithCause<T>(block: () => Promise<T>): Promise<Result<T>>
}

/** Pour les tests du domaine : exécute le bloc, sans base. */
export const immediateTransaction: TransactionPort = {
  call: (block) => block(),
  attempt: async (block) => ({ ok: true, value: await block() }),
  attemptWithCause: async (block) => ({ ok: true, value: await block() }),
}
