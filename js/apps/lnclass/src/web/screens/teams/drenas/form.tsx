import { Drena } from "@lnclass/domain/school/entities/drena"
import type { ReactNode } from "react"
import drenas from "#i18n/generated/teams/drenas.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Field } from "#web/components/field.tsx"

const t = scope(drenas, "teams.drenas.form")

type FormProps = { action: string; method?: "post" | "patch"; values?: { name: string }; hint: ReactNode }

/** Le nom d'une DRENA ; l'aide rappelle que le slug, cible des imports, est figé à la création. */
export const DrenaForm = ({ action, method = "post", values = { name: "" }, hint }: FormProps) => (
  <ActionForm id="drena-form" action={action} method={method} scope="drena" values={values} className="space-y-5">
    <Alert />
    <Field
      name="name"
      label={t("activemodel.attributes.dtos/school/drena_input.name")}
      required
      maxLength={Drena.NAME_MAX}
      autofocus
      autoComplete="off"
      placeholder={t(".name_placeholder")}
      hint={hint}
    />
  </ActionForm>
)
