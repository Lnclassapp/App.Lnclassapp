import assignments from "#i18n/generated/classroom/assignments.ts"
import { scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Badge } from "#web/components/badge.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"
import { dueForTeacher } from "#web/lib/due-date.ts"

const t = scope(assignments, "classroom.assignments.toggle")
const BUTTON = "ui-button ui-button-sm"

export type ToggleProps = {
  classroomPublicId: string
  assignableType: string
  assignableKey: string
  assignableName: string
  /** null : pas encore assigné. */
  assignmentPublicId: string | null
  dueOn?: string | null
  needsSessionDays?: boolean
  /** Obligatoire avec `compact` et `sheet`, qui l'écrivent. */
  classroomName?: string | null
  /** Toute la ligne de la classe : son nom, l'échéance dessous, « Assigné » et ✕. */
  compact?: boolean
  /** Le premier « Assigner » de la page est plein. */
  primary?: boolean
  /** Les boutons de la feuille d'une leçon : « Assigner à <classe> », puis « ✓ Assigné à <classe> » et « Retirer ». */
  sheet?: boolean
}

/** La bascule d'assignation d'un exercice dans une classe ; la page relue après chaque geste lui donne son nouvel état. */
export function Toggle(props: ToggleProps) {
  const { classroomPublicId, assignableType, assignableKey, assignableName: name, assignmentPublicId, dueOn = null } = props
  const { needsSessionDays = false, classroomName = null, compact = false, primary = false, sheet = false } = props
  const names = { name, classroom: classroomName }
  const assignLabel = classroomName ? t(".assign_to_label", names) : t(".assign_label", { name })
  const archiveLabel = classroomName ? t(".archive_from_label", names) : t(".archive_label", { name })

  const mode = { ...(compact && { compact: "1" }), ...(sheet && { sheet: "1" }) }
  const daysPath = `/classrooms/${classroomPublicId}/assignments/new?${new URLSearchParams({ assignable_key: assignableKey, ...mode })}`
  const assign = {
    action: `/classrooms/${classroomPublicId}/assignments`,
    body: { assignable_type: assignableType, assignable_key: assignableKey, ...mode },
    form: { className: "contents" },
    "aria-label": assignLabel,
  }
  const archive = {
    action: `/assignments/${assignmentPublicId}/archive`,
    method: "patch" as const,
    body: { classroom_public_id: classroomPublicId, ...mode },
    form: { className: "contents" },
    "aria-label": archiveLabel,
  }
  const id = `assignment_${classroomPublicId}_${assignableType}_${assignableKey}`

  if (sheet) {
    const assignClass = cx("ps-btn", primary && "ps-btn--primary")
    return (
      // Les boutons de la barre d'actions de la feuille : le conteneur ne pèse pas dans la mise en page.
      <div id={id} className="contents">
        {assignmentPublicId ? (
          <>
            <span className="ps-btn inline-flex items-center gap-2" role="status">
              {t(".sheet_assigned", { classroom: classroomName })}
              {dueOn && <span className="text-sm">{dueForTeacher(dueOn)}</span>}
            </span>
            <ButtonTo {...archive} className="ps-btn">
              {t(".sheet_archive")}
            </ButtonTo>
          </>
        ) : needsSessionDays ? (
          <ModalLink href={daysPath} className={assignClass} aria-label={assignLabel}>
            {t(".sheet_assign", { classroom: classroomName })}
          </ModalLink>
        ) : (
          <ButtonTo {...assign} className={assignClass}>
            {t(".sheet_assign", { classroom: classroomName })}
          </ButtonTo>
        )}
      </div>
    )
  }

  const assignVariant = primary ? "ui-button-primary" : "ui-button-secondary"
  const actions = assignmentPublicId ? (
    <>
      <Badge tone="brand" icon="check" size={compact ? "sm" : "md"}>
        {t(".assigned")}
      </Badge>
      {dueOn && !compact && <span className="text-sm text-mute">{dueForTeacher(dueOn)}</span>}
      {/* Compact : ✕ seul, cible de 48 px ; son nom lu dit l'exercice et la classe. */}
      <ButtonTo {...archive} className={compact ? "ui-icon-button shrink-0" : `${BUTTON} ui-button-ghost`}>
        <Icon name="x-mark" size="sm" />
        {!compact && t(".archive")}
      </ButtonTo>
    </>
  ) : needsSessionDays ? (
    <ModalLink href={daysPath} className={`${BUTTON} ${assignVariant}`} aria-label={assignLabel}>
      <Icon name="plus" size="sm" />
      {t(".assign")}
    </ModalLink>
  ) : (
    <ButtonTo {...assign} className={`${BUTTON} ${assignVariant}`}>
      <Icon name="plus" size="sm" />
      {t(".assign")}
    </ButtonTo>
  )

  if (!compact)
    return (
      <div id={id} className="flex shrink-0 flex-wrap items-center gap-2">
        {actions}
      </div>
    )
  return (
    <div id={id} className="flex items-center justify-between gap-3 px-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-ink">{classroomName}</p>
        {assignmentPublicId && dueOn && <p className="text-xs text-mute">{dueForTeacher(dueOn)}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">{actions}</div>
    </div>
  )
}
