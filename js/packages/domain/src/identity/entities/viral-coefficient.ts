export class ViralCoefficient {
  static readonly TARGET = 0.75
  static readonly AMBITION = 2

  readonly cohortSize: number
  readonly shares: number
  readonly referees: number

  constructor({ cohortSize, shares, referees }: { cohortSize: number; shares: number; referees: number }) {
    this.cohortSize = cohortSize
    this.shares = shares
    this.referees = referees
  }

  get invitationsPerUser(): number | null {
    return this.cohortSize === 0 ? null : this.shares / this.cohortSize
  }

  /** Un partage peut toucher tout un groupe WhatsApp : la conversion peut dépasser 1. */
  get conversionRate(): number | null {
    return this.shares === 0 ? null : this.referees / this.shares
  }

  /** Filleuls par lien de la cohorte, par enseignant : égal à i × c dès qu'il y a des partages. */
  get k(): number | null {
    return this.cohortSize === 0 ? null : this.referees / this.cohortSize
  }

  get isOnTarget(): boolean {
    return this.k !== null && this.k >= ViralCoefficient.TARGET
  }
}
