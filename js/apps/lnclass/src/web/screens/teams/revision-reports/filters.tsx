import type { REPORT_PERIODS, RevisionReportFilters } from "#contracts/teams/revision-reports.ts"
import dashboard from "#i18n/generated/analytics/dashboard.ts"
import revisionReports from "#i18n/generated/teams/revision_reports.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { FIELD_INPUT, FIELD_VALID } from "#web/components/field.tsx"
import { cx } from "#web/lib/cx.ts"

/** Recopiées, mais vérifiées par le type : importer la valeur enverrait zod (22 Ko) au navigateur. */
const PERIODS: typeof REPORT_PERIODS = ["7d", "30d", "90d", "year"]

const t = scope(revisionReports, "teams.revision_reports.filters")
const period = scope(dashboard, "analytics.dashboard.filters.periods")

type Option = [text: string, value: string]
type FiltersProps = { filters: RevisionReportFilters; destination: string; withSource?: boolean }

/** L'adresse d'un écran du rapport avec ces filtres ; un filtre absent n'y figure pas. */
export function reportPath(path: string, { campaign, notion, period }: RevisionReportFilters): string {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries({ campaign, notion, period })) if (value !== null) query.set(name, value)
  return `${path}?${query}`
}

/** Période, source, campagne, notion et publication ; le registre des contacts n'a ni source ni publication. */
export const Filters = ({ filters, destination, withSource = false }: FiltersProps) => (
  <form action={destination} method="get" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
    <Select name="period" selected={filters.period} options={PERIODS.map((key) => [period(`.${key}`), key])} />
    {withSource && (
      <Select
        name="source"
        selected={filters.source}
        options={[[t(".all_sources"), ""], ...filters.sources.map((key): Option => [t(`.sources.${key}`), key])]}
      />
    )}
    <Select
      name="campaign"
      selected={filters.campaign}
      options={[[t(".all_campaigns"), ""], ...filters.campaigns.map(({ shortPath, publicId }): Option => [shortPath, publicId])]}
    />
    <Select
      name="notion"
      selected={filters.notion}
      options={[[t(".all_notions"), ""], ...filters.notions.map(({ name, slug }): Option => [name, slug])]}
    />
    {withSource && (
      <div className="min-w-0 space-y-1">
        <label htmlFor="publication" className="block text-sm text-mute">
          {t(".publication")}
        </label>
        <input
          type="text"
          id="publication"
          name="publication"
          defaultValue={filters.publication ?? undefined}
          maxLength={64}
          placeholder={t(".all_publications")}
          className={cx(FIELD_INPUT, FIELD_VALID)}
        />
      </div>
    )}
    <div className="self-end">
      <Button type="submit" variant="secondary">
        {t(".apply")}
      </Button>
    </div>
  </form>
)

type SelectProps = { name: "period" | "source" | "campaign" | "notion"; selected: string | null; options: Option[] }
const Select = ({ name, selected, options }: SelectProps) => (
  <div className="min-w-0 space-y-1">
    <label htmlFor={name} className="block text-sm text-mute">
      {t(`.${name}`)}
    </label>
    <select id={name} name={name} defaultValue={selected ?? ""} className={cx(FIELD_INPUT, "min-h-tap appearance-none pr-10")}>
      {options.map(([text, value]) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </select>
  </div>
)
