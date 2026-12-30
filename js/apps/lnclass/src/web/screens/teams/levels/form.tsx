import { LevelInput } from "@lnclass/domain/catalog/dtos/level-input"
import { Level } from "@lnclass/domain/catalog/entities/level"
import type { LevelValues } from "#contracts/teams/levels.ts"
import levels from "#i18n/generated/teams/levels.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { RadioGroup } from "#web/components/choice-group.tsx"
import { Field } from "#web/components/field.tsx"

const t = scope(levels, "teams.levels.form")
const LABELS = "activemodel.attributes.dtos/catalog/level_input"

type FormProps = { action: string; method?: "post" | "patch"; values: LevelValues; nameHint: string }

/** Nom, position et cycle d'un niveau ; un nom ou une position pris se disent sous leur champ. */
export const LevelForm = ({ action, method = "post", values, nameHint }: FormProps) => (
  <ActionForm id="level-form" action={action} method={method} scope="level" values={values} className="space-y-5">
    <Alert />
    <Field
      name="name"
      label={t(`${LABELS}.name`)}
      required
      maxLength={Level.NAME_MAX}
      autoComplete="off"
      placeholder={t(".name_placeholder")}
      hint={nameHint}
    />
    <Field
      name="position"
      label={t(`${LABELS}.position`)}
      as="number"
      required
      min={0}
      max={LevelInput.POSITION_MAX}
      step={1}
      inputMode="numeric"
      hint={t(".position_hint")}
    />
    <RadioGroup
      name="cycle"
      label={t(`${LABELS}.cycle`)}
      required
      choices={Level.CYCLES.map((cycle) => [t(`teams.levels.cycles.${cycle}`), cycle])}
    />
  </ActionForm>
)
