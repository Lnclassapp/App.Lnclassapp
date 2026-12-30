import { Material } from "@lnclass/domain/catalog/entities/material"
import type { MaterialValues } from "#contracts/teams/materials.ts"
import common from "#i18n/generated/shared/common.ts"
import materials from "#i18n/generated/teams/materials.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { SubjectBadge } from "#web/components/badge.tsx"
import { Field, FieldError, RequiredMark } from "#web/components/field.tsx"
import { useFormField } from "#web/lib/forms.ts"

const t = scope(materials, "teams.materials.form")
export const categoryName = (category: string): string => scope(common, "materials.categories").dynamic(`.${category}`)
const LABELS = "activemodel.attributes.dtos/catalog/material_input"

type FormProps = { action: string; method?: "post" | "patch"; values: MaterialValues }

/** Nom, abrégé et catégorie d'une matière. */
export const MaterialForm = ({ action, method = "post", values }: FormProps) => (
  <ActionForm id="material-form" action={action} method={method} scope="material" values={values} className="space-y-5">
    <Field
      name="name"
      label={t(`${LABELS}.name`)}
      required
      maxLength={Material.NAME_MAX}
      autofocus
      placeholder={t(".name_placeholder")}
      hint={t(".name_hint", { count: Material.NAME_MAX })}
    />
    <Field
      name="shortname"
      label={t(`${LABELS}.shortname`)}
      required
      maxLength={Material.SHORTNAME_MAX}
      placeholder={t(".shortname_placeholder")}
      hint={t(".shortname_hint", { count: Material.SHORTNAME_MAX })}
    />
    <Categories />
  </ActionForm>
)

/** Chaque catégorie est montrée comme le badge qu'elle donne. Pas d'attribut required : l'oubli revient du serveur, avec son message. */
function Categories() {
  const field = useFormField("category", { hint: true })
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium text-ink">
        {t(`${LABELS}.category`)}
        <RequiredMark />
      </legend>
      <p id={`${field.id}_hint`} className="text-sm text-mute">
        {t(".category_hint")}
      </p>
      <div className="grid gap-2 pt-1 sm:grid-cols-3">
        {Material.CATEGORIES.map((category) => (
          <label
            key={category}
            className="flex min-h-tap cursor-pointer items-center gap-3 rounded-ln border border-line bg-white px-3 transition hover:bg-mist has-checked:border-brand has-checked:ring-4 has-checked:ring-brand/20"
          >
            <input
              type="radio"
              className="size-5 shrink-0 cursor-pointer accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              {...field.aria}
              id={`${field.id}_${category}`}
              name={field.name}
              value={category}
              defaultChecked={field.value === category}
            />
            <SubjectBadge name={categoryName(category)} category={category} />
          </label>
        ))}
      </div>
      {field.error && <FieldError id={`${field.id}_error`}>{field.error}</FieldError>}
    </fieldset>
  )
}
