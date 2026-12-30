export type RegenerationCandidateAttributes = {
  readonly id: number
  readonly publicId: string
  readonly label: string
  readonly schoolId: number
  readonly rotatedAt: Date | null
}

/**
 * label : nom de l'établissement, ou « établissement · classe » (chemin d'une erreur du rapport) ;
 * schoolId : l'établissement lui-même, ou celui de la classe (sujet de l'audit) ; rotatedAt : dernier changement, ou null.
 */
export class RegenerationCandidate implements RegenerationCandidateAttributes {
  readonly id: number
  readonly publicId: string
  readonly label: string
  readonly schoolId: number
  readonly rotatedAt: Date | null

  constructor(attributes: RegenerationCandidateAttributes) {
    this.id = attributes.id
    this.publicId = attributes.publicId
    this.label = attributes.label
    this.schoolId = attributes.schoolId
    this.rotatedAt = attributes.rotatedAt
  }

  changedSince(time: Date): boolean {
    return this.rotatedAt !== null && this.rotatedAt >= time
  }
}
