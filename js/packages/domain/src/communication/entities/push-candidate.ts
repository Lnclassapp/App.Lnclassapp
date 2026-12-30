import { PushMotive, type PushMotiveKey } from "./push-motive.ts"

/** Ce que le gabarit du motif utilise (matière, nombre d'exercices, nature du résultat) : jamais un nom ni une note. */
export type PushVariables = Readonly<Record<string, string | number>>

/** Un motif prêt pour un élève, lu au moment de l'envoi. */
export class PushCandidate {
  readonly userId: number
  readonly motive: PushMotiveKey
  /** Interdit le doublon. */
  readonly objectKey: string
  /** Chemin de la même origine. */
  readonly url: string
  readonly variables: PushVariables
  /** Après, le motif expire. */
  readonly validUntil: Date | null

  constructor(fields: {
    userId: number
    motive: string
    objectKey: string
    url: string
    variables?: PushVariables
    validUntil?: Date | null
  }) {
    if (!PushMotive.isValid(fields.motive)) throw new Error(`motif inconnu : ${fields.motive}`)
    this.userId = fields.userId
    this.motive = fields.motive
    this.objectKey = fields.objectKey
    this.url = fields.url
    this.variables = fields.variables ?? {}
    this.validUntil = fields.validUntil ?? null
  }

  get priority(): number {
    return PushMotive.rank(this.motive)
  }

  isExpired(now: Date): boolean {
    return this.validUntil !== null && this.validUntil.getTime() <= now.getTime()
  }
}
