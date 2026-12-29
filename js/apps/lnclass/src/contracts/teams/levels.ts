import { z } from "zod"
import { sentText, someField } from "./some-field.ts"

export type LevelRowModel = {
  slug: string
  name: string
  position: number
  cycle: string
  seriesNames: string[]
  classroomsCount: number
  coursesCount: number
  /** Faux : aucun nombre positif au plan des classes. */
  generatesClassrooms: boolean
}
export type LevelsModel = { levels: LevelRowModel[] }
export type LevelValues = { name: string | null; position: string | null; cycle: string | null }
export type NewLevelModel = { values: LevelValues }
export type EditLevelModel = { slug: string; values: LevelValues }

export const LevelBody = someField(z.object({ name: sentText, position: sentText, cycle: sentText }))
