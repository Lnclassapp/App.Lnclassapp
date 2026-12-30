import type { PublicGroupModel, PublicNamedModel } from "./level-pages.ts"

export type SeriesPageModel = {
  canonical: string
  level: PublicNamedModel
  series: PublicNamedModel
  /** Les autres séries du niveau qui ont un cours. */
  siblings: PublicNamedModel[]
  groups: PublicGroupModel[]
  totalCount: number
  /** Au moins un cours commun à toutes les séries. */
  common: boolean
}

export const publicSeriesPath = (level: string, series: string): string =>
  `/niveaux/${encodeURIComponent(level)}/${encodeURIComponent(series)}`
