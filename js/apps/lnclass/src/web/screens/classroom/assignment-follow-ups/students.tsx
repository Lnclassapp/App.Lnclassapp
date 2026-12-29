import type { AssignmentFollowUpModel, FollowUpBadge, FollowUpFilter, FollowUpStudent } from "#contracts/classroom/assignment-follow-ups.ts"
import comprehensionTexts from "#i18n/generated/assessment/comprehension.ts"
import followUps from "#i18n/generated/classroom/assignment_follow_ups.ts"
import offline from "#i18n/generated/shared/offline.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { avatarInitials } from "#web/components/avatar.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { REVEAL_LIMIT, useReveal } from "#web/components/reveal.tsx"
import { Row, Unfolded } from "#web/components/screens.tsx"
import { SearchResults } from "#web/components/search-form.tsx"
import { cx } from "#web/lib/cx.ts"
import { MoreButton } from "./more-button.tsx"
import { badgeLabel, medalsOf } from "./reading.ts"

const t = scope(followUps, "classroom.assignment_follow_ups.students")
const student = scope(comprehensionTexts, "assessment.comprehension.student")
const pack = scope(offline, "offline.teacher")

const CHIP =
  "flex min-h-tap shrink-0 items-center rounded-full border px-4 text-sm whitespace-nowrap focus-visible:outline-2 focus-visible:outline-brand"
/** La pastille est neutre : la couleur du palier va sur le trophée seul. */
const TROPHY = { bronze: "text-warning", silver: "text-mute", gold: "text-gold", diamond: "text-info" } as const

/** « Élèves » : des filtres chiffrés dans l'adresse, puis la liste ; changer de filtre ne remonte pas la page. */
export function Students({ followUp }: { followUp: AssignmentFollowUpModel }) {
  const { classroomPublicId, assignmentPublicId, comprehension, filter, students } = followUp
  const chips = chipsOf(followUp).filter(({ count }) => count > 0)
  if (chips.length === 0) return null
  return (
    <SearchResults id="comprehension_frame" className="block space-y-3 transition-opacity aria-busy:opacity-50">
      <h2 className="px-4 text-sm font-medium text-mute">{t(".title")}</h2>
      <nav aria-label={t(".filters_label")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 mask-r-from-90%">
        {chips.map(({ key, label }) => (
          <A
            key={key}
            href={`/classrooms/${classroomPublicId}/assignments/${assignmentPublicId}?filter=${key}`}
            keepScroll
            aria-current={filter === key ? "true" : undefined}
            className={cx(CHIP, filter === key ? "border-brand bg-brand text-on-brand" : "border-line bg-white text-ink hover:bg-mist")}
          >
            {label}
          </A>
        ))}
      </nav>
      {students.length > 0 && (
        // Un autre filtre est une autre liste : elle repart repliée.
        <List key={filter} classroomPublicId={classroomPublicId} students={students} late={followUp.isOverdue} />
      )}
    </SearchResults>
  )

  function chipsOf({ pendingCount }: AssignmentFollowUpModel): { key: FollowUpFilter; label: string; count: number }[] {
    const { done, badgeCounts } = comprehension
    return [
      { key: "pending", label: t(".pending", { count: pendingCount }), count: pendingCount },
      { key: "done", label: t(".done", { count: done }), count: done },
      ...medalsOf(badgeCounts).map((level) => {
        const count = badgeCounts[level]
        return { key: level, label: t(".medal", { level: badgeLabel(level), count }), count }
      }),
    ]
  }
}

type ListProps = { classroomPublicId: string; students: FollowUpStudent[]; late: boolean }

function List({ classroomPublicId, students, late }: ListProps) {
  const reveal = useReveal(students.length)
  return (
    <div id="comprehension_students" className="overflow-hidden rounded-card bg-white py-1">
      <Unfolded value={reveal.left === 0}>
        <ul ref={reveal.ref}>
          {students.map(({ publicId, displayName, done }, index) => (
            <Row
              key={publicId}
              title={displayName}
              href={`/classrooms/${classroomPublicId}/students/${publicId}`}
              icon={avatarInitials(displayName)}
              tint="bg-mist"
              detail={<Detail done={done} />}
              trailing={done ? <GradeBadge badge={done.badge} /> : late && <LateBadge />}
              folded={index >= REVEAL_LIMIT}
            />
          ))}
        </ul>
      </Unfolded>
      {students.length > REVEAL_LIMIT && <MoreButton reveal={reveal} />}
    </div>
  )
}

/** « Fait le 12 oct. », et si le corrigé hors connexion était déjà sur le téléphone avant la copie. */
function Detail({ done }: Pick<FollowUpStudent, "done">) {
  if (done === null) return student(".pending")
  const delivered = done.packDeliveredAt && pack(".pack_before", { delivered: l(done.packDeliveredAt, "short") })
  return (
    <>
      {student(".done_on", { date: l(done.doneOn, student(".done_format")) })}
      {delivered && (
        // biome-ignore lint/a11y/useAriaPropsSupportedByRole: même attribut que la vue Rails
        <span data-pack-mark="true" className="ml-1 text-xs text-warning" title={delivered} aria-label={delivered}>
          {pack(".pack_before_short")}
        </span>
      )}
    </>
  )
}

const LateBadge = () => (
  <Badge tone="warning" dot>
    {student(".late")}
  </Badge>
)

/** La médaille seule, « À refaire » sans médaille ; jamais la note. */
const GradeBadge = ({ badge }: { badge: FollowUpBadge }) => (
  <Badge>
    {badge !== "none" && <Icon name="trophy" variant="mini" size="sm" className={TROPHY[badge]} />}
    <span className="text-ink">{badgeLabel(badge)}</span>
  </Badge>
)
