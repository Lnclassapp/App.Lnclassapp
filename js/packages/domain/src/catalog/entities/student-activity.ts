type Counts = Readonly<Record<"sessions" | "attempts" | "badges" | "reads" | "gaps" | "offlinePacks" | "assignments", number>>

/**
 * Les traces d'élèves d'une leçon, un compte par source (devoirs envoyés, actifs ou archivés, compris) ; une seule suffit à refuser sa suppression.
 * « Je m'entraîne » n'écrit rien : il n'a pas de source.
 */
export class StudentActivity {
  readonly sessions: number
  readonly attempts: number
  readonly badges: number
  readonly reads: number
  readonly gaps: number
  readonly offlinePacks: number
  readonly assignments: number

  constructor(counts: Counts) {
    this.sessions = counts.sessions
    this.attempts = counts.attempts
    this.badges = counts.badges
    this.reads = counts.reads
    this.gaps = counts.gaps
    this.offlinePacks = counts.offlinePacks
    this.assignments = counts.assignments
  }

  static none(): StudentActivity {
    return new StudentActivity({ sessions: 0, attempts: 0, badges: 0, reads: 0, gaps: 0, offlinePacks: 0, assignments: 0 })
  }

  get isAny(): boolean {
    return [this.sessions, this.attempts, this.badges, this.reads, this.gaps, this.offlinePacks, this.assignments].some(
      (count) => count > 0,
    )
  }
}
