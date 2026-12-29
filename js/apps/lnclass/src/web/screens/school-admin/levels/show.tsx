import type { DirectionLevelModel } from "#contracts/school-admin/levels.ts"
import archivals from "#i18n/generated/school_admin/classroom_archivals.ts"
import levels from "#i18n/generated/school_admin/levels.ts"
import { scope } from "#i18n/index.ts"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { ArchivesToggle } from "#web/screens/shared/archives-toggle.tsx"
import { LevelArchiveMenu } from "#web/screens/shared/level-archive-menu.tsx"
import { levelIllustration } from "../levels-helper.ts"
import { RankNote } from "../shared/rank-note.tsx"
import { ClassroomCard } from "./classroom-card.tsx"

const t = scope(levels, "school_admin.levels.show")
const empty = scope(archivals, "school_admin.levels.show")

/** Les classes d'un niveau pour la direction : les actives par nom, puis les archivées récentes, ou toutes. */
export function Show({ level }: { level: DirectionLevelModel }) {
  const { name, slug, activeCount, studentsCount, teachersCount, classrooms, manageable } = level
  const path = `/school-admin/levels/${slug}`
  const illustration = levelIllustration(slug)
  return (
    <Shell title={name} navKey="home">
      <PageHeader
        title={name}
        subtitle={t(".subtitle", {
          classrooms: t(".classrooms", { count: activeCount }),
          students: t(".students", { count: studentsCount }),
        })}
        back={{ label: t(".back"), href: "/school-admin/classrooms" }}
      >
        {manageable && activeCount > 0 && (
          <div className="ml-auto">
            <LevelArchiveMenu
              {...{ name, slug, studentsCount, teachersCount }}
              classroomsCount={activeCount}
              archivePath="/school-admin/school/level-archivals"
            />
          </div>
        )}
      </PageHeader>
      <RankNote note={level.rankNote} />
      {classrooms.length > 0 ? (
        <ul id="level_classrooms" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {classrooms.map((classroom) => (
            <ClassroomCard key={classroom.publicId} classroom={classroom} illustration={illustration} manageable={manageable} />
          ))}
        </ul>
      ) : (
        <p className="rounded-ln border border-line bg-white p-4 text-mute">{empty(".empty")}</p>
      )}
      <div className="mt-4">
        <ArchivesToggle
          hiddenCount={level.olderArchivesCount}
          shown={level.archivesShown}
          showPath={`${path}?archives=1`}
          hidePath={path}
        />
      </div>
    </Shell>
  )
}
