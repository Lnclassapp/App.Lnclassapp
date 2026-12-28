import type { CashboxModel, CashboxWeekModel } from "#contracts/teams/billing/cashboxes.ts"
import billing from "#i18n/generated/teams/billing_cashbox.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { billingWeekRange, money } from "../../billing-helper.ts"

const t = scope(billing, "teams.billing.cashboxes.week")

const WeekTable = ({ week }: { week: CashboxWeekModel }) => (
  <div>
    <table className="w-full text-left text-sm">
      <caption className="sr-only">{t(".caption", { range: billingWeekRange(week) })}</caption>
      <thead className="border-b border-line text-xs text-mute">
        <tr>
          <th scope="col" className="px-3 py-2 font-medium">
            {t(".columns.relay_point")}
          </th>
          <th scope="col" className="px-3 py-2 text-right font-medium">
            {t(".columns.activations")}
          </th>
          <th scope="col" className="px-3 py-2 text-right font-medium">
            {t(".columns.commission")}
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {week.lines.map((line, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: deux points relais peuvent porter le même nom
          <tr key={index}>
            <td className="px-3 py-2 font-medium text-ink">{line.name}</td>
            <td className="px-3 py-2 text-right tabular-nums">{line.activations}</td>
            <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{money(line.commissionXof)}</td>
          </tr>
        ))}
        <tr className="font-medium text-ink">
          <td className="px-3 py-2">{t(".total")}</td>
          <td className="px-3 py-2 text-right tabular-nums">{week.totalActivations}</td>
          <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{money(week.totalXof)}</td>
        </tr>
      </tbody>
    </table>
  </div>
)

const WeekLines = ({ week }: { week: CashboxWeekModel }) =>
  week.lines.length === 0 ? <p className="text-sm text-mute">{t(".empty")}</p> : <WeekTable week={week} />

/** Les commissions à payer ce vendredi, puis les semaines d'avant, repliées. */
export const Week = ({ cashbox: { lastWeek, pastWeeks, currentWeekActivations } }: { cashbox: CashboxModel }) => (
  <Card title={t(".title")} subtitle={billingWeekRange(lastWeek)} id="cashbox_week">
    <WeekLines week={lastWeek} />
    <p className="mt-3 text-xs text-mute">{t(".current", { count: currentWeekActivations })}</p>
    {pastWeeks.length > 0 && (
      <details className="mt-4 border-t border-line pt-3">
        <summary className="min-h-tap cursor-pointer py-2 text-sm font-medium text-brand-strong">{t(".previous")}</summary>
        <div className="space-y-5 pt-2">
          {pastWeeks.map((week) => (
            <section key={week.startsOn}>
              <h3 className="mb-1 text-sm font-medium text-ink">{billingWeekRange(week)}</h3>
              <WeekLines week={week} />
            </section>
          ))}
        </div>
      </details>
    )}
  </Card>
)
