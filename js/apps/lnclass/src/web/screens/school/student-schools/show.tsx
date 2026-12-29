import type { StudentSchoolModel } from "#contracts/school/student-schools.ts"
import texts from "#i18n/generated/school/student_schools.ts"
import common from "#i18n/generated/shared/common.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { homePathFor } from "#web/lib/navigation.ts"
import { StudentRow } from "../../identity/profiles/student-row.tsx"

const t = scope(texts, "school.student_schools.show")
const types = scope(common, "school_types")

/** « Mon établissement » de l'élève, en lecture seule ; atteint depuis « Mon compte » dès lg. */
export const StudentSchool = ({ name, sigle, drenaName, schoolType }: StudentSchoolModel) => (
  <Shell title={t(".page_title")}>
    <div id="student_school_page" className="mx-auto grid w-full max-w-180 grid-cols-1 gap-4">
      <PageHeader title={t(".title")} back={{ label: t(".back"), href: homePathFor("student") }} />
      <Card id="student_school" aria-labelledby="student_school_title">
        <h2 id="student_school_title" className="font-display text-lg leading-tight font-medium">
          {t(".information")}
        </h2>
        <ul className="mt-2 divide-y divide-line">
          <StudentRow icon="building-office-2" label={t(".name")} value={name} />
          {sigle && <StudentRow icon="bars-3-bottom-left" label={t(".sigle")} value={sigle} />}
          <StudentRow icon="map-pin" label={t(".drena")} value={drenaName} />
          <StudentRow icon="tag" label={t(".type")} value={types.dynamic(`.${schoolType}`)} />
        </ul>
      </Card>
    </div>
  </Shell>
)
