import type { CockpitFrameModel } from "#contracts/teams/cockpit/base.ts"
import cockpit from "#i18n/generated/teams/cockpit/shared.ts"
import { scope } from "#i18n/index.ts"
import { cockpitWeekLabel } from "../cockpit-helper.ts"
import { FilterForm } from "./filter-form.tsx"

const t = scope(cockpit, "teams.cockpit.week_picker")

type WeekPickerProps = Pick<CockpitFrameModel, "week" | "weeks"> & {
  action: string
  /** Les filtres propres à l'onglet, déjà validés. */
  extra?: Readonly<Record<string, string>> | undefined
}

/** Les 12 dernières semaines closes, la plus récente d'abord. */
export const WeekPicker = ({ action, week, weeks, extra }: WeekPickerProps) => (
  <FilterForm
    action={action}
    className="mb-5"
    hidden={extra}
    id="cockpit_week"
    name="week"
    label={t(".label")}
    apply={t(".apply")}
    value={week}
    options={weeks.toReversed().map((one) => ({ value: one.monday, label: cockpitWeekLabel(one) }))}
  />
)
