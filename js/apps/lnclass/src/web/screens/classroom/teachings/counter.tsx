import teachingSelections from "#i18n/generated/classroom/teaching_selections.ts"
import { scope } from "#i18n/index.ts"

const t = scope(teachingSelections, "classroom.teachings.counter")

/** Le nombre de classes déclarées, relu à voix haute à chaque bascule. */
export const Counter = ({ count }: { count: number }) => (
  <span id="teaching_counter" aria-live="polite">
    {t(".count", { count })}
  </span>
)
