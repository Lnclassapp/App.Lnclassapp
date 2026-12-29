import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { ActivityModel } from "#contracts/teams/cockpit/activities.ts"
import { FIELD_INPUT, FIELD_VALID } from "#web/components/field.tsx"
import { cx } from "#web/lib/cx.ts"

type DateFieldProps = {
  id: string
  name: string
  label: string
  /** La recherche affichée : une date saisie que le serveur écarte ne reste pas après sa réponse. */
  query: ActivityModel["query"]
  value: CalendarDate | null
  min?: CalendarDate | null
  max: CalendarDate
}

/** Une date qui n'envoie pas le formulaire en changeant : une plage se choisit en deux fois. */
export const DateField = ({ id, name, label, query, value, min = null, max }: DateFieldProps) => (
  <div className="w-full space-y-1 sm:w-auto">
    <label htmlFor={id} className="block text-xs text-mute">
      {label}
    </label>
    <input
      key={JSON.stringify([query, value])}
      type="date"
      id={id}
      name={name}
      defaultValue={value ?? undefined}
      min={min ?? undefined}
      max={max}
      onChange={(event) => event.stopPropagation()}
      className={cx(FIELD_INPUT, "min-h-tap", FIELD_VALID)}
    />
  </div>
)
