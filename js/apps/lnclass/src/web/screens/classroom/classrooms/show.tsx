import type { ClassroomModel } from "#contracts/classroom/classrooms.ts"
import classrooms from "#i18n/generated/classroom/classrooms.ts"
import { scope } from "#i18n/index.ts"
import { Group, InnerHeader, Row } from "#web/components/screens.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Assignments } from "./assignments.tsx"
import { WaveGaps } from "./gaps.tsx"
import { Link } from "./link.tsx"
import { dayNames, Menu } from "./menu.tsx"
import { Roster } from "./roster.tsx"

const t = scope(classrooms, "classroom.classrooms.show")

/** La page d'une classe : fond gris et cartes blanches, comme l'élève. */
export function Show({ classroom }: { classroom: ClassroomModel }) {
  const { publicId, name, sessionDays, studentsCount, link, gaps, roster } = classroom
  const sessions = sessionDays && (sessionDays.length > 0 ? t(".sessions_on", { days: dayNames(sessionDays) }) : t(".sessions_unset"))
  const subtitle = [classroom.schoolLabel, classroom.schoolYear, sessions].filter(Boolean).join(" · ")
  return (
    <Shell title={name} navKey="classrooms">
      <div className="fixed inset-0 -z-10 bg-mist" aria-hidden="true" />
      <div id="classroom_screen" className="mx-auto w-full max-w-180 space-y-6 pb-6">
        <InnerHeader title={name} backHref={classroom.backHref} subtitle={subtitle} actions={<Menu classroom={classroom} />} />
        {/* Sans élève, l'inscription reste en tête : l'écran n'est jamais vide. */}
        {link && studentsCount === 0 && <Link classroom={link} menu={false} />}
        {classroom.noMaterial ? (
          <Group id="assigned_exercises" label={t(".assignments_label")} total={1}>
            <Row title={t(".declare_material")} href="/profile/materials" linkTitle />
          </Group>
        ) : (
          <Assignments classroomPublicId={publicId} assignments={classroom.assignments} today={classroom.today} />
        )}
        {gaps.length > 0 && <WaveGaps classroomPublicId={publicId} gaps={gaps} />}
        {roster && <Roster classroomPublicId={publicId} studentsCount={studentsCount} roster={roster} />}
      </div>
    </Shell>
  )
}
