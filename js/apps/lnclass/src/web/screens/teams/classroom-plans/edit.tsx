import { ClassroomPlan } from "@lnclass/domain/classroom/entities/classroom-plan"
import type { EditClassroomPlanLineModel } from "#contracts/teams/classroom-plans.ts"
import plans from "#i18n/generated/teams/classroom_plans.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { FormWindow } from "../taxonomy-parts.tsx"
import { linePath } from "./line-row.tsx"

const t = scope(plans, "teams.classroom_plans.edit")

/** Les deux nombres d'une ligne du plan ; les classes déjà créées ne changent pas. */
export function EditClassroomPlanLine({ name, values, ...line }: EditClassroomPlanLineModel) {
  const form = "classroom-plan-line-form"
  return (
    <FormWindow
      id="classroom-plan-line-modal"
      home="/teams/classroom-plan"
      form={form}
      title={t(".title", { name })}
      submit={t(".submit")}
      cancel={t(".cancel")}
    >
      <ActionForm id={form} action={linePath(line)} method="patch" scope="classroom_plan_line" values={values} className="space-y-5">
        {(["public_count", "private_count"] as const).map((field) => (
          <Field
            key={field}
            name={field}
            label={t(`activemodel.attributes.dtos/classroom/classroom_plan_line_input.${field}`)}
            as="number"
            required
            min={ClassroomPlan.COUNTS.min}
            max={ClassroomPlan.COUNTS.max}
            step={1}
            inputMode="numeric"
            hint={t(".hint")}
          />
        ))}
        <p className="flex items-start gap-2 rounded-ln bg-mist px-4 py-3 text-sm text-mute">
          <Icon name="information-circle" variant="mini" size="sm" className="mt-0.5 shrink-0 text-info" />
          <span>{t(".untouched")}</span>
        </p>
      </ActionForm>
    </FormWindow>
  )
}
