import type { StageModel } from "#contracts/teams/crm/stages.ts"
import stages from "#i18n/generated/teams/crm/stages.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { type Choice, Field } from "#web/components/field.tsx"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { BaseError } from "../stages/form.tsx"

const t = scope(stages, "teams.crm.owners.form")

/** La personne connectée est proposée la première : « Moi (Awa Koné) ». */
export function OwnerForm({ schoolPublicId, members, values }: Pick<StageModel, "schoolPublicId" | "members" | "values">) {
  const me = useShellUser().publicId
  const [mine, others] = [members.filter(({ publicId }) => publicId === me), members.filter(({ publicId }) => publicId !== me)]
  const choices: Choice[] = [
    ...mine.map(({ publicId, name }) => [t(".me", { name }), publicId] as const),
    ...others.map(({ publicId, name }) => [name, publicId] as const),
    [t(".none"), ""],
  ]
  return (
    <ActionForm
      key={values.owner_public_id}
      action={`/teams/schools/${schoolPublicId}/owner`}
      method="patch"
      scope="owner"
      id="crm-owner-form"
      className="space-y-5"
      values={values}
    >
      {({ errors }) => (
        <>
          <BaseError messages={errors.base} />
          <Field name="owner_public_id" as="select" label={t(".owner")} choices={choices} />
        </>
      )}
    </ActionForm>
  )
}
