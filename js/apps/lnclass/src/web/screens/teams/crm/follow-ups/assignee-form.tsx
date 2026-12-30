import type { EditFollowUpAssigneeModel } from "#contracts/teams/crm/follow-up-assignees.ts"
import followUps from "#i18n/generated/teams/crm/follow_ups.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Field } from "#web/components/field.tsx"
import { useMemberChoices } from "./form.tsx"

const t = scope(followUps, "teams.crm.follow_ups.assignee_form")

export const AssigneeForm = ({ followUpPublicId, members, values }: EditFollowUpAssigneeModel) => (
  <ActionForm
    action={`/teams/follow-ups/${followUpPublicId}/assignee`}
    method="patch"
    scope="follow_up"
    id="follow-up-assignee-form"
    className="space-y-5"
    values={values}
  >
    <Field
      name="assignee_public_id"
      as="select"
      required
      label={t(".assignee")}
      prompt={t(".prompt")}
      choices={useMemberChoices(members)}
    />
  </ActionForm>
)
