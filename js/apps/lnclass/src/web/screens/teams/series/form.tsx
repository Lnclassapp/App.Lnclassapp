import { Series } from "@lnclass/domain/catalog/entities/series"
import type { SeriesValues } from "#contracts/teams/series.ts"
import series from "#i18n/generated/teams/series.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Field } from "#web/components/field.tsx"

const t = scope(series, "teams.series.form")

/** Le nom seul : le code en est tiré à la création et ne change plus. */
export const SeriesForm = ({ action, method = "post", values }: { action: string; method?: "post" | "patch"; values: SeriesValues }) => (
  <ActionForm id="series-form" action={action} method={method} scope="series" values={values} className="space-y-5">
    <Field
      name="name"
      label={t("activemodel.attributes.dtos/catalog/series_input.name")}
      required
      maxLength={Series.NAME_MAX}
      autofocus
      hint={t(".name_hint")}
    />
  </ActionForm>
)
