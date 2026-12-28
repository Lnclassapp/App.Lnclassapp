import type { CashboxRelayModel } from "#contracts/teams/billing/cashboxes.ts"
import billing from "#i18n/generated/teams/billing_cashbox.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Card } from "#web/components/card.tsx"
import { cx } from "#web/lib/cx.ts"
import { money } from "../../billing-helper.ts"

const t = scope(billing, "teams.billing.cashboxes.relays")

const HEAD = "px-2 py-3 text-right font-medium md:px-4"
// Au téléphone, seuls le nom, le versé et le reste dû tiennent sans défilement.
const WIDE_HEAD = "hidden px-4 py-3 text-right font-medium md:table-cell"
const WIDE_CELL = "hidden px-4 py-3 text-right tabular-nums md:table-cell"

/** Les cartes et l'argent de chaque point relais. */
export const Relays = ({ relays }: { relays: readonly CashboxRelayModel[] }) => (
  <Card title={t(".title")} id="cashbox_relays">
    <div>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{t(".caption")}</caption>
        <thead className="border-b border-line text-xs text-mute">
          <tr>
            <th scope="col" className="px-2 py-3 font-medium md:px-4">
              {t(".columns.name")}
            </th>
            <th scope="col" className={WIDE_HEAD}>
              {t(".columns.issued")}
            </th>
            <th scope="col" className={WIDE_HEAD}>
              {t(".columns.activated")}
            </th>
            <th scope="col" className={WIDE_HEAD}>
              {t(".columns.cancelled")}
            </th>
            <th scope="col" className={WIDE_HEAD}>
              {t(".columns.in_circulation")}
            </th>
            <th scope="col" className={HEAD}>
              {t(".columns.remitted")}
            </th>
            <th scope="col" className={HEAD}>
              {t(".columns.due")}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {relays.map((line) => (
            <tr key={line.publicId}>
              <td className="px-2 py-3 font-medium md:px-4">
                <A
                  href={`/teams/points-relais/${line.publicId}`}
                  className="text-brand-strong underline-offset-2 hover:underline focus-visible:underline"
                >
                  {line.name}
                </A>
              </td>
              <td className={WIDE_CELL}>{line.issuedCount}</td>
              <td className={WIDE_CELL}>{line.activatedCount}</td>
              <td className={WIDE_CELL}>{line.cancelledCount}</td>
              <td className={WIDE_CELL}>{line.inCirculation}</td>
              <td className="px-2 py-3 text-right whitespace-nowrap tabular-nums md:px-4">{money(line.remittedXof)}</td>
              <td
                className={cx(
                  "px-2 py-3 text-right font-medium whitespace-nowrap tabular-nums md:px-4",
                  line.dueXof > 0 ? "text-error" : "text-success",
                )}
              >
                {money(line.dueXof)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </Card>
)
