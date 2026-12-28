import type { TeacherTodayGesture } from "@lnclass/domain/classroom/entities/teacher-today"
import type { ReactNode } from "react"
import teacherHomes from "#i18n/generated/classroom/teacher_homes.ts"
import { scope } from "#i18n/index.ts"
import { Row } from "#web/components/screens.tsx"
import { OutboundButton } from "#web/screens/share-helper.ts"
import { levelCataloguePath, overdueWhen } from "../teacher-home-helper.ts"

const t = scope(teacherHomes, "classroom.teacher_homes.today")

type Props = { gesture: TeacherTodayGesture; on: string; folded: boolean; material: string | null }

/** Un geste : un verbe, une classe, une fin. */
export function TodayRow({ gesture, on, folded, material }: Props) {
  const { kind, classroomPublicId, classroomName: classroom, count } = gesture
  const row = { id: `today_${kind}_${classroomPublicId}`, folded }
  const assignment = `/classrooms/${classroomPublicId}/assignments/${gesture.assignmentPublicId}`
  switch (kind) {
    case "chase":
      // La ligne n'est pas un lien : l'action enregistre la relance, puis ouvre WhatsApp.
      return (
        <Row
          {...row}
          tint="bg-warning-soft"
          icon={<span className="text-sm font-medium text-warning">{count}</span>}
          title={t(".chase.title", { count, classroom })}
          detail={t(".chase.detail", { assignment: gesture.assignmentTitle, when: gesture.dueOn && overdueWhen(gesture.dueOn, on) })}
          trailing={
            <OutboundButton path={`${assignment}/reminder`} variant="secondary" size="sm" className="min-h-tap">
              {t(".chase.action")}
            </OutboundButton>
          }
        />
      )
    case "remediate":
      return (
        <Row
          {...row}
          href={`${assignment}#class_remediation`}
          tint="bg-tint-pink"
          icon={<span className="text-sm font-medium text-ink">{t(".remediate.badge", { number: gesture.questionNumber })}</span>}
          title={t(".remediate.title", { number: gesture.questionNumber, classroom })}
          detail={t(".remediate.detail", { count, answered: gesture.answered })}
          trailing={<RowAction>{t(".remediate.action")}</RowAction>}
        />
      )
    case "assign_next":
      return (
        <Row
          {...row}
          href={levelCataloguePath(gesture.levelSlug, gesture.seriesSlug, material)}
          tint="bg-tint-indigo"
          icon={<span className="text-xs font-medium text-ink">{gesture.levelShort}</span>}
          title={t(".assign_next.title", { classroom })}
          detail={t(".assign_next.detail", { count })}
          trailing={<RowAction>{t(".assign_next.action")}</RowAction>}
        />
      )
  }
}

const RowAction = ({ children }: { children: ReactNode }) => <span className="text-base font-medium text-brand-strong">{children}</span>
