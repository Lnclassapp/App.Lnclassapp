import type { LevelClassroomModel } from "#contracts/school-admin/levels.ts"
import archivals from "#i18n/generated/school_admin/classroom_archivals.ts"
import levels from "#i18n/generated/school_admin/levels.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Progress } from "#web/components/progress.tsx"
import { asset } from "#web/lib/asset.ts"
import { cx } from "#web/lib/cx.ts"
import type { Illustration } from "#web/lib/subjects.ts"
import { ClassroomArchiveMenu } from "#web/screens/shared/classroom-archive-menu.tsx"
import { MedalCounts } from "../medals-helper.ts"

const t = scope(levels, "school_admin.levels.classroom_card")
const archivedLabel = scope(archivals, "school_admin.levels.classroom_card")
const CARD =
  "group flex h-full flex-col gap-4 rounded-ln border border-line bg-white p-4 transition focus-visible:outline-2 focus-visible:outline-brand"

type Props = { classroom: LevelClassroomModel; illustration: Illustration; manageable: boolean }

/** Une classe sur la page de son niveau : toute la carte y mène, sauf l'archivée, qui n'a pas de page ; le menu ⋮ est à côté du lien. */
export function ClassroomCard({ classroom, illustration, manageable }: Props) {
  const { publicId, name, archived, studentsCount, teachersCount } = classroom
  const archival = `/school-admin/school/classroom-archivals/${publicId}`
  const heading = (
    <div className="flex items-center gap-3 pr-12">
      <span className={cx("grid size-15 shrink-0 place-items-center rounded-full", illustration.tint, archived && "opacity-60 grayscale")}>
        <img src={asset(illustration.path)} alt="" className="size-10" aria-hidden="true" loading="lazy" />
      </span>
      <div className="min-w-0">
        <p className="truncate font-display text-lg font-medium text-ink">{name}</p>
        {archived && <Badge size="sm">{archivedLabel(".archived")}</Badge>}
      </div>
    </div>
  )
  return (
    <li id={`classroom_${publicId}`} className="relative">
      {classroom.archived ? (
        <div className={CARD}>
          {heading}
          <p className="inline-flex items-center gap-1.5 text-sm text-mute opacity-70">
            <Icon name="users" variant="mini" size="sm" />
            {t(".students", { count: studentsCount })}
          </p>
        </div>
      ) : (
        <A href={`/school-admin/classrooms/${publicId}`} className={`${CARD} hover:border-brand`}>
          {heading}
          <Work {...classroom} />
          <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-medium text-brand-strong">
            {t(".open")}
            <Icon name="arrow-right" variant="mini" size="sm" className="transition group-hover:translate-x-0.5" />
          </span>
        </A>
      )}
      {manageable && (
        <div className="absolute top-2 right-2 z-10">
          <ClassroomArchiveMenu
            {...{ name, publicId, archived, studentsCount, teachersCount }}
            archivePath={`${archival}/archive`}
            restorePath={`${archival}/restore`}
            editPath={`/school-admin/school/classroom-settings/${publicId}/edit`}
          />
        </div>
      )}
    </li>
  )
}

/** Effectif, devoirs, « N sur M » et sa barre dès qu'un devoir est attendu, médailles par exercice. */
function Work({ studentsCount, assignmentsCount, submittedCount, medals }: Extract<LevelClassroomModel, { archived: false }>) {
  const given = studentsCount * assignmentsCount
  const submitted = t(".submitted", { count: submittedCount, total: given })
  return (
    <ul className="space-y-1.5 text-sm text-mute">
      <li className="inline-flex w-full items-center gap-1.5">
        <Icon name="users" variant="mini" size="sm" />
        {t(".students", { count: studentsCount })}
      </li>
      <li className="inline-flex w-full items-center gap-1.5">
        <Icon name="clipboard-document-list" variant="mini" size="sm" />
        {t(".assignments", { count: assignmentsCount })}
      </li>
      {given > 0 && (
        <li className="space-y-1.5">
          <span className="inline-flex w-full items-center gap-1.5">
            <Icon name="chart-bar" variant="mini" size="sm" />
            {submitted}
          </span>
          <Progress done={submittedCount} total={given} label={submitted} />
        </li>
      )}
      <li className="flex w-full items-start gap-1.5">
        <Icon name="academic-cap" variant="mini" size="sm" className="mt-0.5 shrink-0" />
        <MedalCounts counts={medals} />
      </li>
    </ul>
  )
}
