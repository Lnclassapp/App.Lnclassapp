import { ActivityPeriod } from "@lnclass/domain/analytics/entities/activity-period"
import { ActivityRules } from "@lnclass/domain/analytics/entities/activity-rules"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { ActivityFrameModel, ActivityModel, ActivityQueryKey } from "#contracts/teams/cockpit/activities.ts"
import activity from "#i18n/generated/teams/cockpit/activity.ts"
import { scope } from "#i18n/index.ts"
import { type Choice, FIELD_INPUT, FIELD_VALID } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { SearchForm } from "#web/components/search-form.tsx"
import { cx } from "#web/lib/cx.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { COCKPIT_PATHS } from "../tabs.tsx"
import { DateField } from "./date-field.tsx"

const t = scope(activity, "teams.cockpit.activities.filters")
/** La cohorte de rétention suit les filtres sans y paraître. */
const CARRIED = ["population", "cohort_from", "cohort_to"] as const satisfies readonly ActivityQueryKey[]

type FiltersProps = Pick<ActivityModel, "query" | "role" | "period"> & { frame: ActivityFrameModel; today: CalendarDate }

export function Filters({ query, role, period, frame, today }: FiltersProps) {
  const isHydrated = useHydrated()
  const isCustom = period.preset === "custom"
  const shared = { query, min: frame.firstDay, max: today }
  return (
    <SearchForm action={COCKPIT_PATHS.activity} className="mb-5">
      {CARRIED.map((name) => query[name] !== undefined && <input key={name} type="hidden" name={name} value={query[name]} />)}
      <div className="flex flex-col flex-wrap gap-2 sm:flex-row sm:items-end">
        <Select
          name="period"
          label={t(".period")}
          value={period.preset}
          choices={ActivityPeriod.PRESETS.map((preset) => [t(`.periods.${preset}`), preset])}
        />
        <DateField id="activity_from" name="from" label={t(".from")} value={isCustom ? period.from : null} {...shared} />
        <DateField id="activity_to" name="to" label={t(".to")} value={isCustom ? period.to : null} {...shared} />
        <Select
          name="role"
          label={t(".role")}
          value={role}
          choices={(["all", ...ActivityRules.ROLES] as const).map((one) => [t(`.roles.${one}`), one])}
        />
        <Select
          name="school"
          label={t(".school")}
          value={frame.school ?? ""}
          choices={[[t(".all_schools"), ""], ...frame.schools.map(({ name, publicId }) => [name, publicId] as const)]}
        />
        <button
          type="submit"
          hidden={isHydrated}
          className="min-h-tap w-full shrink-0 rounded-ln bg-ink px-5 text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-brand sm:w-auto"
        >
          {t(".apply")}
        </button>
      </div>
    </SearchForm>
  )
}

const Select = ({ name, label, value, choices }: { name: string; label: string; value: string; choices: readonly Choice[] }) => (
  <div className="w-full space-y-1 sm:w-auto">
    <label htmlFor={`activity_${name}`} className="block text-xs text-mute">
      {label}
    </label>
    <div className="relative">
      <select
        key={value}
        id={`activity_${name}`}
        name={name}
        defaultValue={value}
        className={cx(FIELD_INPUT, "min-h-tap appearance-none pr-10", FIELD_VALID)}
      >
        {choices.map(([text, choice]) => (
          <option key={choice} value={choice}>
            {text}
          </option>
        ))}
      </select>
      <Icon name="chevron-down" variant="mini" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-mute" />
    </div>
  </div>
)
