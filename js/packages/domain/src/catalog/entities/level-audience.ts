export type LevelPair = readonly [levelId: number, seriesId: number | null]

/** Les niveaux (niveau, série) des classes actives d'un élève pour l'année, une paire par classe. */
export class LevelAudience {
  readonly pairs: readonly LevelPair[]

  constructor(input: { pairs: readonly LevelPair[] }) {
    this.pairs = Object.freeze([...new Map(input.pairs.map((pair) => [pair.join(":"), pair])).values()])
  }

  static none(): LevelAudience {
    return new LevelAudience({ pairs: [] })
  }

  get isEmpty(): boolean {
    return this.pairs.length === 0
  }

  /** Le cours est du niveau d'une classe, et sans série (commun à toutes) ou de la série de cette classe. */
  covers(course: { levelId: number; seriesId: number | null }): boolean {
    return this.pairs.some(([level, series]) => level === course.levelId && (course.seriesId === null || course.seriesId === series))
  }
}
