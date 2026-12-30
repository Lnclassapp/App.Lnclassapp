import { useContext } from "react"
import type { TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import teacherHomes from "#i18n/generated/classroom/teacher_homes.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Group, Unfolded } from "#web/components/screens.tsx"
import { REVEAL_LIMIT } from "#web/lib/reveal.ts"
import { weekReturns } from "../teacher-home-helper.ts"
import { ToFollowRow } from "./to-follow-row.tsx"

const t = scope(teacherHomes, "classroom.teacher_homes")

/** « Mes classes » : une liste plate, la plus en retard d'abord ; « Voir plus (n) » déplie aussi « + Ajouter une classe ». */
export function ToFollow({ classrooms, history }: Pick<TeacherHomeModel, "classrooms" | "history">) {
  const returns = weekReturns(history)
  return (
    <Group id="teacher_home_classrooms" title={t(".to_follow.title_all")} total={classrooms.length} titleLgOnly>
      {classrooms.map((classroom, index) => (
        <ToFollowRow
          key={classroom.publicId}
          classroom={classroom}
          index={index}
          folded={index >= REVEAL_LIMIT}
          returned={returns.get(classroom.publicId)}
        />
      ))}
      <AddClassroom folded={classrooms.length > REVEAL_LIMIT} />
    </Group>
  )
}

function AddClassroom({ folded }: { folded: boolean }) {
  const unfolded = useContext(Unfolded)
  return (
    <li id="add_classroom" hidden={folded && !unfolded}>
      <A
        href="/teachers/classrooms"
        className="flex min-h-tap items-center px-4 py-2.5 text-base font-semibold text-brand-strong transition hover:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      >
        {t(".add_classroom_card.action")}
      </A>
    </li>
  )
}
