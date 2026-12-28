const N = 624
const M = 397
const UPPER = 0x80000000
const LOWER = 0x7fffffff
const { imul } = Math

/** Random.new(seed) de Ruby (MT19937) : l'ordre d'affichage des propositions doit rester celui de Rails. */
export class RubyRandom {
  readonly #state: Uint32Array
  #index = N

  constructor(seed: number | bigint) {
    const value = BigInt(seed)
    this.#state = seeded(words(value < 0n ? -value : value))
  }

  /** Array#shuffle(random:) ; plusieurs appels continuent la même suite. */
  shuffle<T>(list: readonly T[]): T[] {
    const out = [...list]
    for (let last = out.length - 1; last >= 0; last--) {
      const picked = this.#upTo(last)
      ;[out[last], out[picked]] = [out[picked] as T, out[last] as T]
    }
    return out
  }

  /** limited_rand de Ruby : tire jusqu'à tomber dans les bornes, pour rester équitable. */
  #upTo(limit: number): number {
    if (limit === 0) return 0
    const mask = 2 ** (32 - Math.clz32(limit)) - 1
    for (;;) {
      const value = (this.#next() & mask) >>> 0
      if (value <= limit) return value
    }
  }

  #next(): number {
    if (this.#index === N) {
      twist(this.#state)
      this.#index = 0
    }
    let y = at(this.#state, this.#index++)
    y ^= y >>> 11
    y ^= (y << 7) & 0x9d2c5680
    y ^= (y << 15) & 0xefc60000
    return (y ^ (y >>> 18)) >>> 0
  }
}

const at = (state: Uint32Array, index: number): number => state[index] ?? 0
const mixed = (state: Uint32Array, index: number): number => at(state, index) ^ (at(state, index) >>> 30)

/** La graine en mots de 32 bits, le plus petit d'abord. */
function words(seed: bigint): number[] {
  const list = [Number(seed & 0xffffffffn)]
  for (let rest = seed >> 32n; rest > 0n; rest >>= 32n) list.push(Number(rest & 0xffffffffn))
  return list
}

function filled(first: number): Uint32Array {
  const state = new Uint32Array(N)
  state[0] = first
  for (let i = 1; i < N; i++) state[i] = imul(1812433253, mixed(state, i - 1)) + i
  return state
}

function seeded(key: number[]): Uint32Array {
  // Ruby : une graine de 32 bits prend le chemin court ; un mot de tête égal à 1 est retiré (rand_mt_init).
  if (key.length === 1) return filled(key[0] ?? 0)
  if (key.at(-1) === 1) key.pop()
  const state = filled(19650218)
  let i = 1
  const step = (): void => {
    if (++i < N) return
    state[0] = at(state, N - 1)
    i = 1
  }
  for (let k = 0; k < Math.max(N, key.length); k++) {
    const j = k % key.length
    state[i] = (at(state, i) ^ imul(mixed(state, i - 1), 1664525)) + (key[j] ?? 0) + j
    step()
  }
  for (let k = 0; k < N - 1; k++) {
    state[i] = (at(state, i) ^ imul(mixed(state, i - 1), 1566083941)) - i
    step()
  }
  state[0] = UPPER
  return state
}

function twist(state: Uint32Array): void {
  for (let k = 0; k < N; k++) {
    const y = (at(state, k) & UPPER) | (at(state, (k + 1) % N) & LOWER)
    state[k] = at(state, (k + M) % N) ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0)
  }
}
