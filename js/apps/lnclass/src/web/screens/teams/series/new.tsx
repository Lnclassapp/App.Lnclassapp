import type { NewSeriesModel } from "#contracts/teams/series.ts"
import series from "#i18n/generated/teams/series.ts"
import { scope } from "#i18n/index.ts"
import { FormWindow } from "../taxonomy-parts.tsx"
import { SeriesForm } from "./form.tsx"

const t = scope(series, "teams.series.new")

export const NewSeries = ({ values }: NewSeriesModel) => (
  <FormWindow id="series-modal" home="/teams/series" form="series-form" title={t(".title")} submit={t(".submit")} cancel={t(".cancel")}>
    <SeriesForm action="/teams/series" values={values} />
  </FormWindow>
)
