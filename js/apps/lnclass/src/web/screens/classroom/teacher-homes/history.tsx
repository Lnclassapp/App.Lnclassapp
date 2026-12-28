import type { TeacherHomeAssignment, TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import teacherHomes from "#i18n/generated/classroom/teacher_homes.ts"
import { l, scope } from "#i18n/index.ts"
import { Badge, SubjectBadge } from "#web/components/badge.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { asset } from "#web/lib/asset.ts"
import { REVEAL_LIMIT } from "#web/lib/reveal.ts"
import { subjectIllustration } from "#web/lib/subjects.ts"

const t = scope(teacherHomes, "classroom.teacher_homes.history")

/** « Historique » : les devoirs de la semaine ; absente sans ligne. badges : l'enseignant a plusieurs matières, chaque ligne dit la sienne. */
export function History({ history, on, badges }: Pick<TeacherHomeModel, "history" | "on"> & { badges: boolean }) {
  if (history.length === 0) return null
  return (
    <Group id="teacher_home_history" title={t(".title")} total={history.length} titleLgOnly>
      {history.map((row, index) => {
        const { path, tint } = subjectIllustration(row.materialSlug)
        return (
          <Row
            key={row.publicId}
            id={`history_${row.publicId}`}
            title={row.exerciseTitle}
            href={`/classrooms/${row.classroomPublicId}/assignments/${row.publicId}`}
            icon={<img src={asset(path)} alt="" className="size-7" loading="lazy" />}
            tint={tint}
            detail={<Detail row={row} on={on} badges={badges} />}
            trailing={
              <>
                <span className="block text-base font-bold text-ink tabular-nums">{`${row.done}/${row.present}`}</span>
                <span className="block text-xs text-mute">{t(".done_label", { count: row.done })}</span>
              </>
            }
            folded={index >= REVEAL_LIMIT}
          />
        )
      })}
    </Group>
  )
}

function Detail({ row, on, badges }: { row: TeacherHomeAssignment; on: string; badges: boolean }) {
  const { classroomName: classroom, dueOn, pending } = row
  // Le retard se dit en mots, avec son point ; la pastille ne dit jamais « 0 ».
  const isLate = dueOn !== null && dueOn < on && pending > 0
  return (
    <>
      {badges && (
        <>
          <SubjectBadge name={row.materialName} category={row.materialCategory} size="sm" />{" "}
        </>
      )}
      {dueOn === null ? t(".no_due", { classroom }) : t(".due", { classroom, date: l(dueOn, "due_short") })}
      {isLate && (
        <>
          {" "}
          <Badge tone="warning" size="sm" dot>
            {t(".late", { count: pending })}
          </Badge>
        </>
      )}
    </>
  )
}
