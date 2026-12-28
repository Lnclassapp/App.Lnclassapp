import { z } from "zod"
import { someField } from "./some-field.ts"

export type SeriesRowModel = { slug: string; name: string; levelNames: string[]; classroomsCount: number; coursesCount: number }
/** Une case de la matrice. used : le couple est porté par une classe ou une fiche de cours. */
export type SeriesCellModel = {
  levelSlug: string
  levelName: string
  seriesSlug: string
  seriesName: string
  linked: boolean
  used: boolean
}
export type SeriesMatrixModel = {
  series: { slug: string; name: string }[]
  levels: { slug: string; name: string; cells: SeriesCellModel[] }[]
}
export type SeriesModel = { series: SeriesRowModel[]; matrix: SeriesMatrixModel }
export type SeriesValues = { name: string }
export type NewSeriesModel = { values: SeriesValues }
export type EditSeriesModel = { slug: string; name: string; values: SeriesValues }

export const SeriesBody = someField(z.object({ name: z.string().optional() }))
