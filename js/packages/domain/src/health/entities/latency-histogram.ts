const BOUNDS_MS = [100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 10_000] as const
const CLASSES = BOUNDS_MS.length + 1

const sum = (counts: readonly number[]): number => counts.reduce((total, count) => total + count, 0)

/**
 * Onze classes : ]0, 100], ]100, 200], … ]3000, 10000] et au-delà de 10 s. Chaque classe compte les durées qu'elle contient (pas
 * un cumul), comme les colonnes `le_*` et `gt_10000` de `health_samples`. Un histogramme s'additionne, un percentile non : on
 * additionne les classes, puis on lit le percentile.
 */
export class LatencyHistogram {
  static readonly BOUNDS_MS: readonly number[] = BOUNDS_MS
  static readonly CLASSES = CLASSES

  readonly #counts: number[]

  static fromCounts(counts: readonly number[]): LatencyHistogram {
    if (counts.length !== CLASSES) throw new Error(`expected ${CLASSES} counts, got ${counts.length}`)
    return new LatencyHistogram(counts)
  }

  constructor(counts: readonly number[] = new Array<number>(CLASSES).fill(0)) {
    this.#counts = [...counts]
  }

  /** Un histogramme qu'on remplit : `add` le change, `merge` en rend un nouveau. */
  add(ms: number): this {
    const found = BOUNDS_MS.findIndex((bound) => ms <= bound)
    const index = found === -1 ? BOUNDS_MS.length : found
    this.#counts[index] = (this.#counts[index] ?? 0) + 1
    return this
  }

  merge(other: LatencyHistogram): LatencyHistogram {
    const added = other.counts
    return new LatencyHistogram(this.#counts.map((count, index) => count + (added[index] ?? 0)))
  }

  get counts(): number[] {
    return [...this.#counts]
  }

  get total(): number {
    return sum(this.#counts)
  }

  /**
   * Percentile `fraction` (0..1) en ms, interpolé dans la classe qui contient son rang ; null sans aucune mesure. Dans la classe
   * ouverte (au-delà de 10 s), on ne sait que « au moins 10 000 » : c'est ce qu'on rend.
   */
  percentile(fraction: number): number | null {
    if (!(fraction >= 0 && fraction <= 1)) throw new Error(`fraction must be within 0..1, got ${fraction}`)

    const rank = fraction * this.total
    let before = 0
    for (const [index, count] of this.#counts.entries()) {
      if (count > 0 && before + count >= rank) {
        const floor = BOUNDS_MS[index - 1] ?? 0
        const ceiling = BOUNDS_MS[index]
        return ceiling === undefined ? floor : floor + ((ceiling - floor) * (rank - before)) / count
      }
      before += count
    }
    return null
  }

  /** Part des durées inférieures ou égales à `ms`, de 0 à 1 ; exacte parce que `ms` doit être un seuil de l'histogramme. */
  shareUnder(ms: number): number | null {
    const index = LatencyHistogram.BOUNDS_MS.indexOf(ms)
    if (index === -1) throw new Error(`${ms} is not a bound of the histogram`)
    if (this.total === 0) return null

    return sum(this.#counts.slice(0, index + 1)) / this.total
  }
}
