import type { Choose } from "./world.ts"

/** Rejoue `scenario` pour chaque suite de choix possible, en profondeur d'abord. Rend le nombre de suites jouées. */
export async function exploreAll(scenario: (choose: Choose) => Promise<void>): Promise<number> {
  let prefix: number[] = []
  for (let runs = 1; ; runs += 1) {
    const taken: number[] = []
    const counts: number[] = []
    await scenario((count) => {
      const choice = prefix[taken.length] ?? 0
      taken.push(choice)
      counts.push(count)
      return choice
    })
    let depth = taken.length - 1
    while (depth >= 0 && (taken[depth] ?? 0) + 1 >= (counts[depth] ?? 0)) depth -= 1
    if (depth < 0) return runs
    prefix = [...taken.slice(0, depth), (taken[depth] ?? 0) + 1]
  }
}

/** Tirage reproductible (mulberry32) : la graine d'un échec suffit à le rejouer. */
export function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** Un ordre au hasard, et une panne de temps en temps. */
export function chooseRandomly(random: () => number, faultShare: number): Choose {
  return (count, faultsFrom) => {
    const within = (from: number, to: number) => from + Math.floor(random() * (to - from))
    return count > faultsFrom && random() < faultShare ? within(faultsFrom, count) : within(0, faultsFrom)
  }
}
