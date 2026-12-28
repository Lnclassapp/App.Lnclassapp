import { isBlank } from "../../shared/natural-key.ts"

/** Les niveaux du programme ; un autre nom reste tel quel. */
const SHORT = new Map([
  ["2nde", "2de"],
  ["1ère", "1re"],
])
const ORDINAL = /^(\d+)ème$/

/** Le nom court d'un niveau et de sa série : « 6e », « 2de A », « 1re D », « Tle D ». */
export const LevelShortName = {
  for({ level, series = null }: { level: string; series?: string | null }): string {
    const short = SHORT.get(level) ?? level.replace(ORDINAL, "$1e")
    return isBlank(series) ? short : `${short} ${series}`
  },
}
