import { CRITERIA } from "@lnclass/trial-contract"
import type { Comparison } from "./compare.ts"
import { type FrameSample, MIN_FRAMES } from "./frames.ts"

/** unmeasured : pas assez de mesures pour conclure. Jamais « ok » dans le doute. */
export type Verdict = "ok" | "bad" | "unmeasured"

export const MIN_COPIES = 10

export function median(values: readonly number[]): number | null {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const high = sorted[middle]
  if (high === undefined) return null
  const low = sorted.length % 2 === 0 ? (sorted[middle - 1] ?? high) : high
  return Math.round((low + high) / 2)
}

/** Les 10 derniers démarrages, tous : aucun n'est écarté parce qu'il est lent. */
export const counted = <T>(launches: readonly T[]): T[] => launches.slice(-CRITERIA.launches)

export function launchVerdict(times: readonly number[]): Verdict {
  const middle = median(counted(times))
  if (middle === null || times.length < CRITERIA.launches) return "unmeasured"
  return middle <= CRITERIA.launch_median_ms ? "ok" : "bad"
}

export const smoothShare = ({ frames, under_33ms }: FrameSample): number => (frames === 0 ? 0 : under_33ms / frames)

export function framesVerdict(sample: FrameSample | undefined): Verdict {
  // Peu d'images en un temps fixe veut dire « saccadé », pas « à refaire » : on le dit même sous le minimum.
  if (!sample || sample.frames === 0) return "unmeasured"
  if (smoothShare(sample) < CRITERIA.smooth_share) return "bad"
  return sample.frames >= MIN_FRAMES ? "ok" : "unmeasured"
}

export function copiesVerdict(comparison: Comparison | null): Verdict {
  if (!comparison) return "unmeasured"
  if (comparison.lost.length > CRITERIA.lost_copies || comparison.duplicated.length > 0) return "bad"
  return comparison.waiting === 0 && comparison.kept >= MIN_COPIES ? "ok" : "unmeasured"
}
