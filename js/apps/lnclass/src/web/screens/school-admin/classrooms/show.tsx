import { type ReactNode, useEffect, useRef } from "react"
import type { DirectionClassroomModel, DirectionStudentModel } from "#contracts/school-admin/classrooms.ts"
import rosterTexts from "#i18n/generated/classroom/classrooms.ts"
import classrooms from "#i18n/generated/school_admin/classrooms.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { Field } from "#web/components/field.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { SearchButton, SearchForm, SearchResults } from "#web/components/search-form.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { badgesTip } from "#web/screens/assessment/badges-helper.ts"
import { Gaps } from "#web/screens/classroom/classrooms/gaps.tsx"
import { Link } from "#web/screens/classroom/classrooms/link.tsx"
import { RosterTitle } from "#web/screens/classroom/classrooms/roster-title.tsx"
import { MedalCounts } from "../medals-helper.ts"

const t = scope(classrooms, "school_admin.classrooms.show")
const page = scope(classrooms, "school_admin.classrooms")
const roster = scope(rosterTexts, "classroom.classrooms.roster")

/** La page d'une classe pour la direction : le lien, les fiches à revoir, trois chiffres, puis chaque élève. */
export function Show({ classroom }: { classroom: DirectionClassroomModel }) {
  const { publicId, name, levelName, levelSlug, studentsCount, gaps } = classroom
  return (
    <Shell title={name} navKey="home">
      <PageHeader
        title={name}
        subtitle={t(".subtitle", { level: levelName, count: studentsCount })}
        back={{ label: levelName, href: `/school-admin/levels/${levelSlug}` }}
      />
      <div id={`classroom_link_block_${publicId}`} className="mb-5">
        <Link classroom={classroom.link} />
      </div>
      {gaps.length > 0 && (
        <div className="mb-5">
          <Gaps classroomPublicId={publicId} gaps={gaps} />
        </div>
      )}
      <Figures classroom={classroom} />
      <Students classroom={classroom} />
    </Shell>
  )
}

/** Devoirs donnés, rendus sur attendus en nombres entiers, médailles par exercice ; ni moyenne ni pourcentage. */
function Figures({ classroom }: { classroom: DirectionClassroomModel }) {
  const { assignmentsCount, studentsCount, submittedCount, medals } = classroom
  const total = studentsCount * assignmentsCount
  return (
    <ul id="classroom_figures" className="mb-5 grid grid-cols-2 gap-3">
      <Tile label={t(".figures.assignments")}>{assignmentsCount}</Tile>
      <Tile label={t(".figures.submitted")} tip={page(".tips.submission_rate")}>
        {total === 0 ? (
          <>
            <span aria-hidden="true">—</span>
            <span className="sr-only">{page(".not_computed")}</span>
          </>
        ) : (
          t(".figures.submitted_of", { count: submittedCount, total })
        )}
      </Tile>
      <Tile label={t(".figures.medals")} tip={badgesTip()} wide>
        <MedalCounts counts={medals} />
      </Tile>
    </ul>
  )
}

const Tile = ({ label, tip, wide = false, children }: { label: string; tip?: string; wide?: boolean; children: ReactNode }) => (
  <li className={cx("rounded-ln bg-mist px-3 py-4", wide && "col-span-2")}>
    <span className={cx("block font-display font-medium tabular-nums", wide ? "text-lg" : "text-2xl")}>{children}</span>
    <span className="block text-sm text-mute">
      {label} {tip && <InfoTip label={label}>{tip}</InfoTip>}
    </span>
  </li>
)

function Students({ classroom }: { classroom: DirectionClassroomModel }) {
  const { publicId, studentsCount, newStudentsCount, search, students } = classroom
  const path = `/school-admin/classrooms/${publicId}`
  const form = useRef<HTMLFormElement>(null)
  // La recherche effacée (bouton, retour arrière) se lit aussi dans le champ, jamais sous les doigts de qui écrit.
  useEffect(() => {
    const field = form.current?.elements.namedItem("q")
    if (field instanceof HTMLInputElement && field !== document.activeElement) field.value = search
  }, [search])
  const removed = useFocusAfterRemoval(studentsCount)
  return (
    <Card id="classroom_students">
      <RosterTitle count={studentsCount} newCount={newStudentsCount} />
      {studentsCount === 0 ? (
        <EmptyState title={t(".empty")} icon="users" />
      ) : (
        <>
          <SearchForm
            ref={form}
            action={path}
            id="student-work-search"
            role="search"
            aria-label={t(".search.label")}
            className="mb-4 flex items-end gap-3"
          >
            <div className="min-w-0 flex-1">
              <Field name="q" id="student_work_search_q" as="search" label={t(".search.label")} defaultValue={search} autoComplete="off" />
            </div>
            <SearchButton variant="secondary" id={`student-work-search-submit-${publicId}`}>
              {t(".search.submit")}
            </SearchButton>
          </SearchForm>
          <SearchResults id="student_work_students">
            <p aria-live="polite" className="mb-3 text-sm text-mute">
              {t(".search.count", { count: students.length })}
            </p>
            {students.length === 0 ? (
              <EmptyState title={t(".search.empty")} icon="magnifying-glass">
                <Button href={path} variant="secondary">
                  {t(".search.clear")}
                </Button>
              </EmptyState>
            ) : (
              <StudentsTable classroom={classroom} onRemoved={removed} />
            )}
          </SearchResults>
        </>
      )}
    </Card>
  )
}

/** Après un retrait, la page relue a perdu la ligne : le focus revient au titre de la liste (UDR-0081 §3.7). */
function useFocusAfterRemoval(studentsCount: number): () => void {
  const isRemoved = useRef(false)
  const shown = useRef(studentsCount)
  useEffect(() => {
    if (isRemoved.current && shown.current !== studentsCount) {
      isRemoved.current = false
      document.getElementById("classroom_roster_title")?.focus()
    }
    shown.current = studentsCount
  }, [studentsCount])
  return () => {
    isRemoved.current = true
  }
}

type TableProps = { classroom: DirectionClassroomModel; onRemoved: () => void }

/** Au téléphone, chaque élève est une ligne empilée, sans tableau à glisser. */
function StudentsTable({ classroom, onRemoved }: TableProps) {
  const { publicId, name, assignmentsCount, students } = classroom
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-left text-sm sm:min-w-xl">
        <caption className="sr-only">{t(".caption", { classroom: name })}</caption>
        <thead className="border-b border-line text-xs text-mute max-sm:sr-only">
          <tr>
            <th scope="col" className="px-2 py-3 font-medium">
              {t(".columns.student")}
            </th>
            <th scope="col" className="px-2 py-3 text-right align-top font-medium">
              {t(".columns.submitted")}
            </th>
            <th scope="col" className="px-2 py-3 text-right align-top font-medium">
              {t(".columns.medals")} <InfoTip label={t(".columns.medals")}>{badgesTip()}</InfoTip>
            </th>
            <th scope="col" className="w-12 px-2 py-3">
              <span className="sr-only">{t(".columns.actions")}</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {students.map((student) => (
            <StudentRow
              key={student.publicId}
              student={student}
              href={`/classrooms/${publicId}/students/${student.publicId}`}
              assignmentsCount={assignmentsCount}
              onRemoved={onRemoved}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Rien pour la voie du code. */
const viaOf = (joinedVia: string): string | null =>
  joinedVia === "standard" ? roster(".via.standard") : joinedVia === "link" ? roster(".via.link") : null

type RowProps = { student: DirectionStudentModel; href: string; assignmentsCount: number; onRemoved: () => void }

function StudentRow({ student, href, assignmentsCount, onRemoved }: RowProps) {
  const { publicId, displayName, newcomer, submittedCount, medals } = student
  const via = viaOf(student.joinedVia)
  return (
    <tr id={`student_${publicId}`} className="max-sm:grid max-sm:grid-cols-content-action max-sm:gap-x-3 max-sm:py-3">
      <th scope="row" className="px-2 py-3 font-medium text-ink max-sm:col-start-1 max-sm:py-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="w-full sm:w-auto">
            <A href={href} className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand">
              {displayName}
            </A>
          </p>
          {newcomer && (
            <span className="shrink-0">
              <Badge tone="brand" size="sm">
                {roster(".new")}
              </Badge>
            </span>
          )}
          {via && <p className="text-xs font-normal text-mute sm:w-full">{via}</p>}
        </div>
      </th>
      <td
        data-label={t(".columns.submitted")}
        className="px-2 py-3 text-right tabular-nums max-sm:col-start-1 max-sm:pt-1 max-sm:pb-0 max-sm:text-left max-sm:text-xs max-sm:cell-label"
      >
        {t(".submitted", { count: submittedCount, total: assignmentsCount })}
      </td>
      <td
        data-label={t(".columns.medals")}
        className="px-2 py-3 text-right max-sm:col-start-1 max-sm:py-0 max-sm:text-left max-sm:text-xs max-sm:cell-label"
      >
        <MedalCounts counts={medals} />
      </td>
      <td className="px-2 py-1 text-right max-sm:col-start-2 max-sm:row-span-3 max-sm:row-start-1 max-sm:self-center">
        <Removal publicId={publicId} name={displayName} action={href} onRemoved={onRemoved} />
      </td>
    </tr>
  )
}

/** Le menu ⋮ d'une ligne : « Retirer de la classe », confirmé en nommant l'élève. */
function Removal({ publicId, name, action, onRemoved }: { publicId: string; name: string; action: string; onRemoved: () => void }) {
  const dialog = `remove-student-${publicId}`
  return (
    <>
      <Dropdown label={roster(".actions_label", { name })} id={`student-actions-${publicId}`} fixed>
        <DropdownItem dialog={dialog} icon="user-minus" tone="danger">
          {roster(".remove")}
        </DropdownItem>
      </Dropdown>
      <Modal
        title={roster(".remove_title", { name })}
        id={dialog}
        size="sm"
        footer={
          <>
            <ModalClose variant="secondary">{roster(".cancel")}</ModalClose>
            <Button type="submit" form={`${dialog}-form`} variant="danger" icon="user-minus">
              {roster(".remove_confirm")}
            </Button>
          </>
        }
      >
        <p className="text-left text-sm text-mute">{roster(".remove_warning", { name })}</p>
        <ActionForm action={action} method="delete" id={`${dialog}-form`} onSuccess={onRemoved} />
      </Modal>
    </>
  )
}
