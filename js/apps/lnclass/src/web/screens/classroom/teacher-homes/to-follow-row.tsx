import type { TeacherHomeClassroom } from "#contracts/classroom/teacher-homes.ts"
import teacherHomes from "#i18n/generated/classroom/teacher_homes.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { Progress } from "#web/components/progress.tsx"
import { Row } from "#web/components/screens.tsx"
import { levelTint } from "#web/lib/subjects.ts"
import { classroomSigle } from "../teacher-home-helper.ts"

const t = scope(teacherHomes, "classroom.teacher_homes.to_follow")

type Props = {
  classroom: TeacherHomeClassroom
  index: number
  /** Les copies rendues et attendues cette semaine ; absent sans devoir. */
  returned: readonly [done: number, total: number] | undefined
  folded: boolean
}

/** Une classe : son sigle sur une teinte en rotation, les copies rendues de la semaine et l'effectif. */
export function ToFollowRow({ classroom: { publicId, name, levelName, students: count }, index, returned, folded }: Props) {
  const students = t(".students", { count })
  return (
    <Row
      id={`classroom_${publicId}`}
      title={name}
      href={`/classrooms/${publicId}`}
      detail={returned ? <Returned returned={returned} students={students} /> : students}
      trailing={<Icon name="chevron-right" variant="mini" className="text-mute" />}
      folded={folded}
      tint={levelTint(index)}
      icon={<span className="text-sm font-medium text-ink">{classroomSigle(name, levelName)}</span>}
    />
  )
}

function Returned({ returned: [done, total], students }: { returned: readonly [number, number]; students: string }) {
  return (
    <>
      <span className="my-1.5 block">
        <Progress done={done} total={total} role="teacher" label={t(".returned_label", { count: done, total })} />
      </span>
      {`${t(".returned", { count: done, total })} · ${students}`}
    </>
  )
}
