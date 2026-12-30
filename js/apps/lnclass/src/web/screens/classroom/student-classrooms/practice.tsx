import studentClassrooms from "#i18n/generated/classroom/student_classrooms.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"

const t = scope(studentClassrooms, "classroom.student_classrooms.practice")

/** « Entraîne-toi seul », quand « Ma classe » n'a rien à montrer : vers les cours du niveau ; sans niveau connu, la phrase seule. */
export const Practice = ({ levelName }: { levelName: string }) => (
  <section
    id="student_classroom_practice"
    aria-labelledby="student_classroom_practice_title"
    className="flex flex-col items-center gap-2 rounded-card border border-line bg-white p-5 text-center shadow-card sm:p-6"
  >
    <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand-strong" aria-hidden="true">
      <Icon name="light-bulb" />
    </span>
    <h2 id="student_classroom_practice_title" className="font-display text-lg leading-tight font-medium text-balance">
      {t(".title")}
    </h2>
    {levelName.trim() && (
      <Button href="/courses" id="student_classroom_practice_action" variant="secondary" iconEnd="arrow-right" className="mt-2">
        {t(".action")}
      </Button>
    )}
    <p className="max-w-prose text-sm text-mute text-balance">{t(".description")}</p>
  </section>
)
