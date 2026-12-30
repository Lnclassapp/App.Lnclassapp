import { mersenneTwister } from "./mersenne-twister.ts"

/** list.shuffle(random: Random.new(seed)) de Ruby : l'ordre d'affichage des propositions doit être le même partout. */
export const rubyShuffle = <T>(list: readonly T[], seed: number | bigint): T[] => {
  const next = mersenneTwister(BigInt(seed))
  const out = [...list]
  for (let last = out.length - 1; last >= 0; last--) {
    const picked = randomUpTo(next, last)
    ;[out[last], out[picked]] = [out[picked] as T, out[last] as T]
  }
  return out
}

/** limited_rand de Ruby : tire jusqu'à tomber dans les bornes, pour rester équitable. */
const randomUpTo = (next: () => number, limit: number): number => {
  if (limit === 0) return 0
  const mask = 2 ** (32 - Math.clz32(limit)) - 1
  for (;;) {
    const value = (next() & mask) >>> 0
    if (value <= limit) return value
  }
}

/** Entities::Assessment::AnswerShuffle.for. avoid : la solution, que le mélange ne doit jamais montrer telle quelle. */
export const answerShuffle = (
  sessionId: number | bigint,
  questionId: number | bigint,
  ids: readonly number[],
  avoid?: readonly number[],
): number[] => {
  const shuffled = rubyShuffle(
    [...ids].sort((a, b) => a - b),
    BigInt(sessionId) ^ BigInt(questionId),
  )
  const solved =
    avoid !== undefined && shuffled.length > 1 && shuffled.length === avoid.length && shuffled.every((id, i) => id === avoid[i])
  return solved ? [...shuffled.slice(1), ...shuffled.slice(0, 1)] : shuffled
}
