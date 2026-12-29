import sessionDays from "#i18n/generated/classroom/session_days.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"

const t = scope(sessionDays, "classroom.session_days.edit")
/** 1 = lundi … 6 = samedi. */
const WEEKDAYS = [1, 2, 3, 4, 5, 6] as const
const DAY =
  "flex min-h-tap cursor-pointer items-center justify-center rounded-ln border border-line bg-white text-sm font-medium text-ink transition " +
  "hover:bg-mist has-checked:border-brand-strong has-checked:bg-brand-soft has-checked:text-brand-strong " +
  "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"

type WeekdayChoicesProps = { checked: readonly number[]; prefix: string; name: string }

/** Les six jours de séance possibles, en cases à cocher. */
export const WeekdayChoices = ({ checked, prefix, name }: WeekdayChoicesProps) => (
  <div className="grid grid-cols-3 gap-2">
    {WEEKDAYS.map((day) => (
      <label key={day} className={DAY}>
        <input type="checkbox" name={name} value={day} defaultChecked={checked.includes(day)} id={`${prefix}_${day}`} className="sr-only" />
        <span aria-hidden="true">{t(`.short.${day}`)}</span>
        <span className="sr-only">{t(`.long.${day}`)}</span>
      </label>
    ))}
  </div>
)

/** L'erreur sous les jours : elle se cache dès qu'un jour est coché, et revient si tout est décoché. */
export const WeekdaysError = ({ id, hidden, children }: { id: string; hidden: boolean; children: string }) => (
  <p id={id} hidden={hidden} className="flex items-center gap-1.5 text-sm font-medium text-error">
    <Icon name="exclamation-circle" variant="mini" size="sm" />
    {children}
  </p>
)
