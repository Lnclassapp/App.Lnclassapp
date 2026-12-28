import type { CashboxSchoolModel } from "#contracts/teams/billing/cashboxes.ts"
import billing from "#i18n/generated/teams/billing_cashbox.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { money } from "../../billing-helper.ts"

const t = scope(billing, "teams.billing.cashboxes.schools")

/** La commission cumulée de chaque école. */
export const Schools = ({ schools }: { schools: readonly CashboxSchoolModel[] }) => (
  <Card title={t(".title")} subtitle={t(".note")} id="cashbox_schools">
    {schools.length === 0 ? (
      <p className="text-sm text-mute">{t(".empty")}</p>
    ) : (
      <div>
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{t(".caption")}</caption>
          <thead className="border-b border-line text-xs text-mute">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                {t(".columns.school")}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t(".columns.subscriptions")}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t(".columns.commission")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {schools.map((line, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: deux écoles peuvent porter le même nom
              <tr key={index}>
                <td className="px-3 py-2 font-medium text-ink">{line.name}</td>
                <td className="px-3 py-2 text-right tabular-nums">{line.subscriptions}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{money(line.commissionXof)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </Card>
)
