import { NationalCode } from "@lnclass/domain/school/entities/national-code"
import { School } from "@lnclass/domain/school/entities/school"
import type { EditSchoolModel } from "#contracts/teams/schools.ts"
import common from "#i18n/generated/shared/common.ts"
import joinRequests from "#i18n/generated/teams/join_requests.ts"
import schools from "#i18n/generated/teams/schools.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { RadioGroup } from "#web/components/choice-group.tsx"
import { type Choice, Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { SCHOOLS_PATH } from "./schools-parts.ts"

const t = scope(schools, "teams.schools.form")
const tLabels = scope(schools, "activemodel.attributes.dtos/school/school_input")
const tNational = scope(joinRequests, "teams.schools.form")
const tCommon = scope(common, "school_types")

/** Changer le type ou le cycle ne touche à aucune classe. */
export const SchoolForm = ({ publicId, values, drenas }: EditSchoolModel) => (
  <ActionForm id="school-form" action={`${SCHOOLS_PATH}/${publicId}`} method="patch" scope="school" values={values} className="space-y-5">
    <Field
      name="name"
      label={tLabels(".name")}
      required
      maxLength={School.NAME_MAX}
      autofocus
      hint={t(".name_hint", { count: School.NAME_MAX })}
    />
    <div className="grid gap-5 sm:grid-cols-2">
      <Field
        name="sigle"
        label={tLabels(".sigle")}
        maxLength={School.SIGLE_MAX}
        placeholder={t(".sigle_placeholder")}
        hint={t(".sigle_hint", { count: School.SIGLE_MAX })}
      />
      <Field
        name="drena_public_id"
        label={tLabels(".drena_public_id")}
        as="select"
        required
        choices={drenas.map(({ name, publicId: drena }): Choice => [name, drena])}
      />
    </div>
    <Field
      name="national_code"
      label={tNational("activemodel.attributes.dtos/school/school_input.national_code")}
      maxLength={NationalCode.LENGTH}
      inputMode="numeric"
      autoComplete="off"
      hint={tNational(".national_code_hint")}
    />
    <div className="grid gap-5 sm:grid-cols-2">
      <Field
        name="school_type"
        label={tLabels(".school_type")}
        as="select"
        required
        choices={School.SCHOOL_TYPES.map((type): Choice => [tCommon.dynamic(`.${type}`), type])}
      />
      <Field
        name="status"
        label={tLabels(".status")}
        as="select"
        required
        choices={School.STATUSES.map((status): Choice => [tCommon.dynamic(`school_statuses.${status}`), status])}
      />
    </div>
    <RadioGroup
      name="cycle"
      label={tLabels(".cycle")}
      required
      choices={School.CYCLES.map((cycle): Choice => [t.dynamic(`teams.schools.cycles.${cycle}`), cycle])}
    />
    <p className="flex items-start gap-2 rounded-ln bg-info-soft p-3 text-sm text-info">
      <Icon name="information-circle" variant="mini" className="mt-0.5" />
      <span>{t(".classrooms_hint")}</span>
    </p>
  </ActionForm>
)
