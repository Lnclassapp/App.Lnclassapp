import { Drena } from "@lnclass/domain/school/entities/drena"
import type { ReactNode } from "react"
import drenas from "#i18n/generated/teams/drenas.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"

const t = scope(drenas, "teams.drenas.form")

type FormProps = { action: string; method?: "post" | "patch"; values?: { name: string }; hint: ReactNode }

/** Le nom d'une DRENA ; l'aide rappelle que le slug, cible des imports, est figé à la création. */
export const DrenaForm = ({ action, method = "post", values = { name: "" }, hint }: FormProps) => (
  <ActionForm id="drena-form" action={action} method={method} scope="drena" values={values} className="space-y-5">
    {({ errors }) => (
      <>
        {errors["base"] && (
          <div role="alert" className="flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
            <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
            <p>{toSentence(errors["base"])}</p>
          </div>
        )}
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
      </>
    )}
  </ActionForm>
)
