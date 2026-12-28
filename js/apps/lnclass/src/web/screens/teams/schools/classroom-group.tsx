import type { ClassroomCardModel, ClassroomGroupModel } from "#contracts/teams/classroom-archivals.ts"
import classrooms from "#i18n/generated/classroom/classrooms.ts"
import archivals from "#i18n/generated/teams/classroom_archivals.ts"
import schools from "#i18n/generated/teams/schools.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ArchivesToggle, ClassroomArchiveMenu, LevelArchiveMenu } from "#web/components/archive-menus.tsx"
import { Badge } from "#web/components/badge.tsx"
import { CopyButton } from "#web/components/browser-buttons.tsx"
import { cx } from "#web/lib/cx.ts"

const t = scope(schools, "teams.schools.classroom_group")
const archives = scope(archivals, "teams.schools.classroom_group")
const link = scope(classrooms, "classroom.classrooms.link")

/** `teams/schools/_classroom_group` : les classes d'un niveau, sur la fiche d'un établissement. */
export function ClassroomGroup(props: { level: ClassroomGroupModel; schoolPublicId: string; archivesShown: boolean }) {
  const { level, schoolPublicId, archivesShown } = props
  const { slug, classrooms: active, archived, hiddenCount } = level
  const heading = `level_${slug}_title`
  const archivedCount = archived.length + hiddenCount
  const school = `/teams/schools/${schoolPublicId}`
  return (
    // scroll-mt : l'ancre #level_<slug> du bouton des archives ne passe pas sous la barre fixe.
    <section id={`level_${slug}`} aria-labelledby={heading} className="scroll-mt-24">
      <div className="mb-4 flex items-center justify-between gap-3 border-b border-line pb-3">
        <h3 id={heading} className="font-display text-lg font-medium">
          {level.name}
        </h3>
        <div className="flex items-center gap-2">
          <Badge size="sm">{t(".count", { count: active.length })}</Badge>
          {archivedCount > 0 && <Badge size="sm">{archives(".archived_count", { count: archivedCount })}</Badge>}
          {active.length > 0 && (
            <LevelArchiveMenu
              name={level.name}
              slug={slug}
              classroomsCount={active.length}
              studentsCount={level.studentsCount}
              teachersCount={level.teachersCount}
              archivePath={`${school}/level-archivals`}
            />
          )}
        </div>
      </div>
      {active.length === 0 && archived.length === 0 && <p className="text-sm text-mute">{archives(".empty")}</p>}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {[...active, ...archived].map((classroom) => (
          <ClassroomCard key={classroom.publicId} classroom={classroom} school={school} />
        ))}
      </ul>
      {/* Le bouton des archives vit sous son niveau, état vide compris. */}
      {(hiddenCount > 0 || (archivesShown && archived.length > 0)) && (
        <div className="mt-3">
          <ArchivesToggle
            hiddenCount={hiddenCount}
            shown={archivesShown && hiddenCount === 0}
            showPath={`${school}?archives=1#level_${slug}`}
            hidePath={`${school}#level_${slug}`}
          />
        </div>
      )}
    </section>
  )
}

function ClassroomCard({ classroom, school }: { classroom: ClassroomCardModel; school: string }) {
  const { publicId, name, studentsCount, teacherNames, joinUrl } = classroom
  const archived = classroom.status === "archived"
  return (
    <li
      id={`classroom_${publicId}`}
      className="relative rounded-card border border-line bg-white p-4 shadow-card transition hover:border-brand/40 hover:shadow-lift"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {/* Une classe archivée n'a plus de page : son nom n'est pas un lien. */}
          {archived ? (
            <>
              <p className="truncate font-display font-medium text-mute">{name}</p>
              <Badge size="sm">{t(".archived")}</Badge>
            </>
          ) : (
            <A
              href={`/classrooms/${publicId}`}
              top
              className="font-display font-medium after:absolute after:inset-0 after:rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              {name}
            </A>
          )}
        </div>
        <div className="flex items-center gap-2">
          <ClassroomArchiveMenu
            name={name}
            publicId={publicId}
            archived={archived}
            studentsCount={studentsCount}
            teachersCount={teacherNames.length}
            archivePath={`${school}/classroom-archivals/${publicId}/archive`}
            restorePath={`${school}/classroom-archivals/${publicId}/restore`}
            editPath={`${school}/classroom-settings/${publicId}/edit`}
          />
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="text-xs text-mute">{t(".students")}</dt>
          <dd className={cx("tabular-nums font-medium", archived && "text-mute")}>{studentsCount}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-xs text-mute">{t(".teachers")}</dt>
          <dd className="truncate">{teacherNames.length > 0 ? teacherNames.join(", ") : t(".no_teacher")}</dd>
        </div>
      </dl>
      {joinUrl !== null && (
        <div className="relative z-10 mt-3">
          <CopyButton text={joinUrl} copied={link(".copied")} icon="link" aria-label={t(".copy_link_label", { name })}>
            {link(".copy")}
          </CopyButton>
        </div>
      )}
    </li>
  )
}
