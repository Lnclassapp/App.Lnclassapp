import type { HomeToDo } from "#contracts/classroom/student-homes.ts"
import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { dueText } from "#web/lib/due-date.ts"

const t = scope(studentHomes, "classroom.student_homes.to_do")

/** « À faire » : les autres exercices assignés pas encore faits, par échéance ; rien s'il n'y en a pas. */
export function ToDo({ exercises, today }: { exercises: readonly HomeToDo[]; today: string }) {
  if (exercises.length === 0) return null
  return (
    <Group id="student_to_do" title={t(".title")} total={exercises.length}>
      {exercises.map(({ publicId, title, materialName, dueOn }, index) => (
        <Row
          key={publicId}
          id={`student_to_do_${publicId}`}
          title={title}
          href={`/exercises/${publicId}`}
          linkTitle
          detail={[materialName, dueText(dueOn, today)].filter((part) => part !== null).join(" · ")}
          folded={index >= REVEAL_LIMIT}
        />
      ))}
    </Group>
  )
}
