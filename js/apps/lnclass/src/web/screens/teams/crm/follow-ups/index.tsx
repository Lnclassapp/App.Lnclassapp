import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { FollowUpRow, FollowUpsModel, PageOf } from "#contracts/teams/crm/follow-ups.ts"
import common from "#i18n/generated/teams/crm/common.ts"
import followUps from "#i18n/generated/teams/crm/follow_ups.ts"
import signalTexts from "#i18n/generated/teams/crm/signals.ts"
import { scope } from "#i18n/index.ts"
import { PageHeader } from "#web/components/page-header.tsx"
import { Pagination } from "#web/components/pagination.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Tabs } from "#web/components/tabs.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { FollowUpCard, FollowUpTableRow } from "./follow-up.tsx"
import { SignalsPanel } from "./signals-panel.tsx"

const t = scope(followUps, "teams.crm.follow_ups.index")
const signalsLabel = scope(signalTexts, "teams.crm.signals.tabs")(".signals")
const title = scope(common, "teams.crm.follow_ups.index")(".title")
const COLUMNS = ["school", "due", "assignee", "reason", "actions"] as const

/** La page « Relances » : à relancer, les miennes, et pour l'admin celles sans destinataire. */
export function FollowUps({ today, tab, allSchools, signals, mine, orphans }: FollowUpsModel) {
  const tabs = [
    { key: "signals", label: signalsLabel, content: <SignalsPanel page={signals} allSchools={allSchools} /> },
    { key: "mine", label: t(".tabs.mine"), content: <Panel kind="mine" today={today} page={mine} /> },
    ...(orphans ? [{ key: "orphans", label: t(".tabs.orphans"), content: <Panel kind="orphans" today={today} page={orphans} /> }] : []),
  ]
  return (
    <Shell title={title}>
      <PageHeader title={title} back={{ label: t(".back"), href: "/teams" }} />
      <Tabs key={tab} id="follow-ups" label={t(".tabs_label")} selected={tab} tabs={tabs} />
    </Shell>
  )
}

type PanelProps = { kind: "mine" | "orphans"; today: CalendarDate; page: PageOf<FollowUpRow> }

function Panel({ kind, today, page: { rows, page, pages } }: PanelProps) {
  if (rows.length === 0) return <EmptyState title={t(`.empty_${kind}`)} icon="check-circle" />
  return (
    <>
      <div className="hidden md:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{t(`.tabs.${kind}`)}</caption>
          <thead className="text-mute">
            <tr>
              {COLUMNS.map((column) => (
                <th key={column} scope="col" className="pr-4 pb-2 font-medium">
                  {t(`.columns.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <FollowUpTableRow key={row.publicId} row={row} today={today} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="space-y-3 md:hidden">
        {rows.map((row) => (
          <FollowUpCard key={row.publicId} row={row} today={today} />
        ))}
      </div>
      <Pagination page={page} pages={pages} param={`${kind}_page`} />
    </>
  )
}
