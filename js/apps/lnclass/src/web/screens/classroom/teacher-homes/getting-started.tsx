import { TeacherGettingStarted, type TeacherGettingStartedStep } from "@lnclass/domain/classroom/entities/teacher-getting-started"
import type { TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import teacherHomes from "#i18n/generated/classroom/teacher_homes.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge } from "#web/components/badge.tsx"
import { OutboundButton } from "#web/screens/share-helper.ts"
import { levelCataloguePath, onlyMaterial } from "../teacher-home-helper.ts"

const t = scope(teacherHomes, "classroom.teacher_homes.getting_started")
const ACTION =
  "inline-flex min-h-tap items-center rounded-ln px-2 text-base font-medium text-brand-strong transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-brand"

type Props = Pick<TeacherHomeModel, "courseLevels" | "materials"> & NonNullable<TeacherHomeModel["gettingStarted"]>

/** « Lancez votre première classe » : quatre étapes, jusqu'au premier devoir donné ; aucun bouton « Masquer ». */
export function GettingStarted({ steps, firstClassroomPublicId: first, courseLevels: [level], materials }: Props) {
  // Le catalogue du niveau de sa première classe, de sa matière si elle est seule.
  const catalogue = levelCataloguePath(level?.levelSlug ?? null, level?.seriesSlug ?? null, onlyMaterial(materials)?.slug ?? null)
  return (
    <section
      id="teacher_home_getting_started"
      aria-labelledby="teacher_home_getting_started_title"
      className="min-w-0 rounded-card bg-white p-4"
    >
      <h2 id="teacher_home_getting_started_title" className="text-lg font-medium text-ink">
        {t(".title")}
      </h2>
      <p className="text-sm text-mute">{t(".progress", { count: steps.filter(({ done }) => done).length })}</p>
      <ul className="mt-2 divide-y divide-line">
        {steps.map((step) => (
          <li key={step.key} id={`getting_started_${step.key}`} className="flex min-h-tap items-center gap-3 py-2.5">
            <span className="w-18 shrink-0">
              <StepBadge step={step} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base leading-snug font-medium text-ink">{t(`.${step.key}.title`)}</span>
              {step.key === "students" && !step.done && first && <span className="block text-sm text-mute">{t(".students.detail")}</span>}
            </span>
            {!step.done && <StepAction step={step.key} first={first} catalogue={catalogue} />}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Un mot ou un compte, jamais la couleur seule. */
function StepBadge({ step: { done, progress } }: { step: TeacherGettingStartedStep }) {
  if (done) return <Badge tone="success">{t(".done")}</Badge>
  if (progress === null) return <Badge tone="brand">{t(".todo")}</Badge>
  return <Badge tone="brand">{t(".students_progress", { count: progress, goal: TeacherGettingStarted.STUDENTS_GOAL })}</Badge>
}

/** Sans classe, ni lien à partager, ni page où montrer le QR code. */
function StepAction({ step, first, catalogue }: { step: TeacherGettingStartedStep["key"]; first: string | null; catalogue: string }) {
  switch (step) {
    case "classrooms":
      return <StepLink href="/teachers/classrooms">{t(".classrooms.action")}</StepLink>
    case "share":
      return (
        first && (
          <OutboundButton path={`/classrooms/${first}/link-shares`} variant="secondary" size="sm" className="min-h-tap">
            {t(".share.action")}
          </OutboundButton>
        )
      )
    case "students":
      return first && <StepLink href={`/classrooms/${first}#classroom_link`}>{t(".students.action")}</StepLink>
    case "assignment":
      return <StepLink href={catalogue}>{t(".assignment.action")}</StepLink>
  }
}

const StepLink = ({ href, children }: { href: string; children: string }) => (
  <A href={href} preload={false} className={ACTION}>
    {children}
  </A>
)
