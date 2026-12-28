const N = 624
const M = 397
const UPPER = 0x80000000
const LOWER = 0x7fffffff
const { imul } = Math

/** MT19937, amorcé comme Random.new(seed) de Ruby. Rend un tirage de 32 bits à chaque appel. */
export const mersenneTwister = (seed: bigint): (() => number) => {
  const state = seeded(words(seed < 0n ? -seed : seed))
  let index = N
  return () => {
    if (index === N) {
      twist(state)
      index = 0
    }
    let y = at(state, index++)
    y ^= y >>> 11
    y ^= (y << 7) & 0x9d2c5680
    y ^= (y << 15) & 0xefc60000
    return (y ^ (y >>> 18)) >>> 0
  }
}

const at = (state: Uint32Array, index: number): number => state[index] ?? 0

/** La graine en mots de 32 bits, le plus petit d'abord. */
const words = (seed: bigint): number[] => {
  const list = [Number(seed & 0xffffffffn)]
  for (let rest = seed >> 32n; rest > 0n; rest >>= 32n) list.push(Number(rest & 0xffffffffn))
  return list
}

const fill = (first: number): Uint32Array => {
  const state = new Uint32Array(N)
  state[0] = first
  for (let i = 1; i < N; i++) state[i] = imul(1812433253, at(state, i - 1) ^ (at(state, i - 1) >>> 30)) + i
  return state
}

const seeded = (key: number[]): Uint32Array => {
  // Ruby : une graine de 32 bits prend le chemin court ; un mot de tête égal à 1 est retiré (rand_mt_init).
  if (key.length === 1) return fill(key[0] ?? 0)
  if (key.at(-1) === 1) key.pop()
  const state = fill(19650218)
  let i = 1
  const step = (): void => {
    if (++i < N) return
    state[0] = at(state, N - 1)
    i = 1
  }
  const previous = (): number => at(state, i - 1) ^ (at(state, i - 1) >>> 30)
  for (let k = 0; k < Math.max(N, key.length); k++) {
    const j = k % key.length
    state[i] = (at(state, i) ^ imul(previous(), 1664525)) + (key[j] ?? 0) + j
    step()
  }
  for (let k = 0; k < N - 1; k++) {
    state[i] = (at(state, i) ^ imul(previous(), 1566083941)) - i
    step()
  }
  state[0] = UPPER
  return state
}

const twist = (state: Uint32Array): void => {
  for (let k = 0; k < N; k++) {
    const y = (at(state, k) & UPPER) | (at(state, (k + 1) % N) & LOWER)
    state[k] = at(state, (k + M) % N) ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0)
  }
}
