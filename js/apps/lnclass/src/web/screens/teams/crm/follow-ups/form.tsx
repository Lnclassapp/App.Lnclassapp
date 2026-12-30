import { FollowUp } from "@lnclass/domain/crm/entities/follow-up"
import type { Member, NewFollowUpModel } from "#contracts/teams/crm/follow-ups.ts"
import followUps from "#i18n/generated/teams/crm/follow_ups.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { type Choice, Field } from "#web/components/field.tsx"
import { useShellUser } from "#web/lib/shell-context.tsx"

const t = scope(followUps, "teams.crm.follow_ups.form")

/** « Awa Koné (moi) » pour la personne connectée. */
export function useMemberChoices(members: readonly Member[]): Choice[] {
  const me = useShellUser().publicId
  return members.map(({ publicId, name }) => [publicId === me ? t(".me", { name }) : name, publicId])
}

export const FollowUpForm = ({ schoolPublicId, members, values }: NewFollowUpModel) => (
  <ActionForm
    action={`/teams/schools/${schoolPublicId}/follow-ups`}
    scope="follow_up"
    id="follow-up-form"
    className="space-y-5"
    values={values}
  >
    <Field name="due_on" as="date" required label={t(".due_on")} />
    <Field name="assignee_public_id" as="select" required label={t(".assignee")} choices={useMemberChoices(members)} />
    <Field
      name="reason"
      required
      label={t(".reason")}
      maxLength={FollowUp.REASON_MAX}
      hint={t(".reason_hint", { count: FollowUp.REASON_MAX })}
    />
  </ActionForm>
)
