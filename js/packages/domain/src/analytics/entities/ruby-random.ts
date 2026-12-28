const SIZE = 624
const SHIFT = 397

/** Random de Ruby (Mersenne Twister, graine de 32 bits) : à graine égale, Node et Rails tirent le même ordre. */
export class RubyRandom {
  readonly #state = new Uint32Array(SIZE)
  #index = SIZE

  constructor(seed: number) {
    this.#state[0] = seed
    for (let i = 1; i < SIZE; i++) {
      const previous = this.#word(i - 1)
      this.#state[i] = Math.imul(1_812_433_253, previous ^ (previous >>> 30)) + i
    }
  }

  /** Array#shuffle(random:) : rend une copie mélangée. */
  shuffle<T>(items: readonly T[]): T[] {
    const pool = [...items]
    const shuffled: T[] = []
    for (let last = pool.length - 1; last >= 0; last--) {
      const drawn = this.#upTo(last)
      // Le tiré va à la fin, le dernier prend sa place.
      const tail = pool.splice(last, 1)
      shuffled.unshift(...(drawn === last ? tail : pool.splice(drawn, 1, ...tail)))
    }
    return shuffled
  }

  #word(index: number): number {
    return this.#state[index % SIZE] ?? 0
  }

  /** Entier de 0 à limit compris : on retire tant que le tirage masqué dépasse la limite. */
  #upTo(limit: number): number {
    if (limit === 0) return 0
    const mask = 2 ** (32 - Math.clz32(limit)) - 1
    let value = this.#next() & mask
    while (value > limit) value = this.#next() & mask
    return value
  }

  #next(): number {
    if (this.#index >= SIZE) this.#refill()
    let word = this.#word(this.#index++)
    word ^= word >>> 11
    word ^= (word << 7) & 0x9d2c5680
    word ^= (word << 15) & 0xefc60000
    return (word ^ (word >>> 18)) >>> 0
  }

  #refill(): void {
    for (let i = 0; i < SIZE; i++) {
      const mixed = (this.#word(i) & 0x80000000) | (this.#word(i + 1) & 0x7fffffff)
      this.#state[i] = this.#word(i + SHIFT) ^ (mixed >>> 1) ^ (mixed & 1 ? 0x9908b0df : 0)
    }
    this.#index = 0
  }
}
