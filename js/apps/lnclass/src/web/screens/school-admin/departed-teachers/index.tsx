import type { DepartedTeacherModel, DepartedTeachersModel } from "#contracts/school-admin/departed-teachers.ts"
import texts from "#i18n/generated/school_admin/departed_teachers.ts"
import { l, type Moment, scope, toDate } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { RankNote } from "../shared/rank-note.tsx"
import { BackToTeachers, TEACHERS_PATH } from "../teachers/back-link.tsx"
import { Materials } from "../teachers/materials.tsx"

const t = scope(texts, "school_admin.departed_teachers.index")

/** « Enseignants retirés » : une ligne par départ ouvert ; « Réintégrer » sans confirmation. */
export const DepartedTeachers = ({ schoolName, teachers, manageable, rankNote }: DepartedTeachersModel) => (
  <Shell title={t(".page_title")} navKey="teachers">
    <BackToTeachers>{t(".back")}</BackToTeachers>
    <PageHeader title={t(".title")} subtitle={schoolName} />
    <RankNote note={rankNote} />
    {teachers.length > 0 ? (
      <Card id="departed_teachers" padding="none">
        <ul className="divide-y divide-line" aria-label={t(".list_label")}>
          {teachers.map((teacher) => (
            <Row key={teacher.publicId} teacher={teacher} manageable={manageable} />
          ))}
        </ul>
      </Card>
    ) : (
      <div id="departed_teachers">
        <EmptyState title={t(".empty.title")} description={t(".empty.description")} icon="archive-box" />
      </div>
    )}
  </Shell>
)

const Row = ({
  teacher: { publicId, name, materials, detachedAt },
  manageable,
}: {
  teacher: DepartedTeacherModel
  manageable: boolean
}) => (
  <li id={`departed_teacher_${publicId}`} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
    <div className="flex min-w-0 flex-col gap-1">
      <span className="font-medium text-ink">{name}</span>
      <span>
        <Materials materials={materials} missing={t(".missing")} />
      </span>
      <span className="text-sm text-mute">{t(".detached_on", { date: day(detachedAt) })}</span>
    </div>
    {manageable && (
      <ActionForm id={`reinstate-${publicId}-form`} action={`${TEACHERS_PATH}/${publicId}/reinstatement`}>
        <Button type="submit" variant="secondary" size="sm" icon="arrow-uturn-left" aria-label={t(".reinstate_label", { name })}>
          {t(".reinstate")}
        </Button>
      </ActionForm>
    )}
  </li>
)

/** Le premier du mois s'écrit « 1er ». */
function day(moment: Moment): string {
  const date = toDate(moment)
  return date.getUTCDate() === 1 ? `1er ${l(date, "%B %Y")}` : l(date.toISOString().slice(0, 10), "long")
}
