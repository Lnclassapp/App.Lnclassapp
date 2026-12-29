import type { SchoolTeacherModel, TeachersModel } from "#contracts/school-admin/teachers.ts"
import texts from "#i18n/generated/school_admin/teachers.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { RankNote } from "../shared/rank-note.tsx"
import { TEACHERS_PATH } from "./back-link.tsx"
import { Materials } from "./materials.tsx"

const t = scope(texts, "school_admin.teachers.index")

/** « Enseignants » de la direction : nom, matières, classes de l'année ; « Retirer » dans le menu ⋮. */
export const Teachers = ({ schoolName, teachers, manageable, rankNote }: TeachersModel) => (
  <Shell title={t(".page_title")} navKey="teachers">
    <PageHeader title={t(".title")} subtitle={t(".subtitle", { school: schoolName, count: teachers.length })}>
      <Button href={`${TEACHERS_PATH}/departed`} variant="secondary" size="sm" icon="archive-box">
        {t(".departed")}
      </Button>
    </PageHeader>
    <RankNote note={rankNote} />
    {teachers.length > 0 ? (
      <Card id="school_teachers" padding="none" className="overflow-hidden">
        {/* Au téléphone, le tableau défile dans sa carte, jamais la page ; le ⋮ reste collé au bord droit. */}
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-xl text-left text-sm">
            <caption className="sr-only">{t(".caption", { school: schoolName })}</caption>
            <thead className="border-b border-line text-xs text-mute">
              <tr>
                {(["teacher", "material", "classrooms"] as const).map((column) => (
                  <th key={column} scope="col" className="px-4 py-3 font-medium">
                    {t(`.columns.${column}`)}
                  </th>
                ))}
                <th scope="col" className="sticky-actions px-4 py-3">
                  <span className="sr-only">{t(".columns.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {teachers.map((teacher) => (
                <Row key={teacher.publicId} teacher={teacher} manageable={manageable} />
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    ) : (
      <EmptyState title={t(".empty.title")} description={t(".empty.description")} icon="user-group" />
    )}
  </Shell>
)

const Row = ({
  teacher: { publicId, name, materials, classroomNames },
  manageable,
}: {
  teacher: SchoolTeacherModel
  manageable: boolean
}) => (
  <tr id={`teacher_${publicId}`}>
    <th scope="row" className="px-4 py-3 font-medium text-ink">
      {name}
    </th>
    <td className="px-4 py-3">
      <Materials materials={materials} missing={t(".missing")} />
    </td>
    {classroomNames.length > 0 ? (
      <td className="px-4 py-3 text-ink">{classroomNames.join(", ")}</td>
    ) : (
      <td className="px-4 py-3 text-mute">{t(".no_classroom")}</td>
    )}
    <td className="sticky-actions px-4 py-3 text-right">
      {manageable && (
        <div className="flex justify-end">
          <Dropdown label={t(".actions", { name })} id={`teacher-actions-${publicId}`} fixed>
            <DropdownItem href={`${TEACHERS_PATH}/${publicId}/removal`} modal icon="user-minus" tone="danger">
              {t(".remove")}
            </DropdownItem>
          </Dropdown>
        </div>
      )}
    </td>
  </tr>
)
