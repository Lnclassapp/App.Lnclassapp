import { type ReactNode, useState } from "react"
import type {
  ClassroomSide,
  ConfirmClassroomChangeModel,
  StudentClassroomChangeModel,
} from "#contracts/classroom/student-classroom-changes.ts"
import studentClassroomChanges from "#i18n/generated/classroom/student_classroom_changes.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { isPickerPage } from "../use-picker-page.ts"
import { NewStudentClassroomChange } from "./new.tsx"

const t = scope(studentClassroomChanges, "classroom.student_classroom_changes.confirm")
const CHANGE_PATH = "/students/classroom/change"
const FOLLOWS = ["results", "gaps", "account"] as const
const LEAVES = ["work", "teacher"] as const

/** « Changer de classe ? » : ce que l'élève quitte, ce qu'il rejoint, ce qui le suit. Un refus rend la page « Changer de classe ». */
export function ConfirmStudentClassroomChange(props: ConfirmClassroomChangeModel) {
  const { current, destination, otherSchool, viaLink, fields } = props
  // Le refus ne vaut que pour cette confirmation : la suivante, à la même adresse, arrive avec d'autres `fields`.
  const [refusal, setRefusal] = useState<{ of: typeof fields; page: StudentClassroomChangeModel } | null>(null)
  if (refusal?.of === fields) return <NewStudentClassroomChange {...refusal.page} />
  return (
    <Shell title={t(".page_title")}>
      <div className="grid w-full max-w-160 grid-cols-1">
        <PageHeader title={t(".title")} />
        <Card>
          <dl className="flex flex-col gap-2">
            <Side term={t(".leaving")} side={current} background="bg-white" color="text-ink" />
            <div className="flex justify-center text-mute" aria-hidden="true">
              <Icon name="arrow-down" variant="mini" />
            </div>
            <Side
              term={t(".joining")}
              side={destination}
              background="bg-brand-soft"
              color="text-brand-strong"
              badge={
                otherSchool && (
                  <Badge tone="brand" size="sm">
                    {t(".other_school")}
                  </Badge>
                )
              }
              note={viaLink && <span className="mt-0.5 block text-xs text-mute">{t(".via_link")}</span>}
            />
          </dl>
        </Card>
        <Section id="classroom-change-follows" title={t(".follows_title")}>
          {FOLLOWS.map((key) => (
            <li key={key} className="flex items-start gap-2 text-sm text-ink">
              <Icon name="check-circle" variant="mini" size="sm" className="mt-0.5 shrink-0 text-success" />
              {t(`.follows.${key}`)}
            </li>
          ))}
        </Section>
        <Section id="classroom-change-leaves" title={t(".leaves_title")}>
          {LEAVES.map((key) => (
            <li key={key} className="flex items-start gap-2 text-sm text-ink">
              <Icon name="information-circle" variant="mini" size="sm" className="mt-0.5 shrink-0 text-mute" />
              {t(`.leaves.${key}`, { classroom: current.name })}
            </li>
          ))}
        </Section>
        {/* Seul ce bouton écrit ; les champs reçus repartent tels quels, le serveur relit la classe. */}
        <ActionForm
          action={CHANGE_PATH}
          id="student-classroom-change-confirm"
          className="mt-8 flex flex-col gap-3 sm:flex-row-reverse sm:justify-start"
          onFailure={({ data }) => {
            if (isPickerPage(data)) setRefusal({ of: fields, page: data as StudentClassroomChangeModel })
          }}
        >
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} autoComplete="off" />
          ))}
          <Button type="submit" size="lg" className="w-full sm:w-auto">
            {t(".submit")}
          </Button>
          <Button variant="ghost" size="lg" href={viaLink ? "/students" : CHANGE_PATH} className="w-full sm:w-auto">
            {t(".cancel")}
          </Button>
        </ActionForm>
      </div>
    </Shell>
  )
}

type SideProps = { term: string; side: ClassroomSide; background: string; color: string; badge?: ReactNode; note?: ReactNode }

const Side = ({ term, side, background, color, badge, note }: SideProps) => (
  <div className="flex flex-col">
    <dt className="px-4 text-sm font-medium text-mute">{term}</dt>
    <dd className={cx("mt-1 rounded-ln px-4 py-3", background)}>
      <span className="flex flex-wrap items-center gap-2">
        <span className={cx("font-display text-lg leading-tight font-medium", color)}>{side.name}</span>
        {badge}
      </span>
      <span className="mt-0.5 block text-sm text-mute">{t(".details", { level: side.levelName, school: side.schoolName })}</span>
      {note}
    </dd>
  </div>
)

const Section = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section className="mt-6" aria-labelledby={id}>
    <h2 id={id} className="font-display text-base font-medium text-ink">
      {title}
    </h2>
    <ul className="mt-2 space-y-2">{children}</ul>
  </section>
)
