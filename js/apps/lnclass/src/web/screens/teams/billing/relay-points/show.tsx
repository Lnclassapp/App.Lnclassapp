import type { ReactNode } from "react"
import type { RelayPointModel } from "#contracts/teams/billing/relay-points.ts"
import billing from "#i18n/generated/teams/billing_relay_points.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { money, thousands } from "../../billing-helper.ts"
import { ModalButton } from "../modal-button.tsx"

const t = scope(billing, "teams.billing.relay_points.show")
const long = (date: string): string => l(date, "long").trim()

/** La fiche d'un point relais : ses écoles, sa caisse, ses versements et ses lots de cartes. */
export function RelayPoint({ publicId, name, location, phone, active, schoolNames, cashbox, remittances, batches }: RelayPointModel) {
  const path = `/teams/points-relais/${publicId}`
  return (
    <Shell title={name} navKey="billing">
      <PageHeader title={name} subtitle={location} back={{ label: t(".back"), href: "/teams/points-relais" }}>
        <ModalButton href={`${path}/edit`} variant="secondary" icon="pencil-square">
          {t(".edit")}
        </ModalButton>
        <ModalButton href={`/teams/versements/new?relay_point_public_id=${publicId}`} variant="secondary" icon="banknotes">
          {t(".new_remittance")}
        </ModalButton>
        <ModalButton href={`${path}/lots/new`} icon="plus">
          {t(".new_batch")}
        </ModalButton>
      </PageHeader>
      <div className="space-y-6">
        <Card>
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-mute">{t(".phone")}</dt>
              <dd>
                <A href={`tel:${phone}`} className="inline-flex min-h-tap items-center gap-2 whitespace-nowrap text-brand-strong">
                  <Icon name="phone" size="sm" />
                  {phone}
                </A>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-mute">{t(".state")}</dt>
              <dd className="font-medium text-ink">{t(active ? ".active" : ".inactive")}</dd>
            </div>
            <div className="sm:col-span-3">
              <dt className="text-xs text-mute">{t(".schools")}</dt>
              <dd className="mt-1 flex flex-wrap gap-2">
                {schoolNames.map((school, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: deux écoles peuvent porter le même nom
                  <span key={index} className="rounded-full bg-mist px-3 py-1 text-ink">
                    {school}
                  </span>
                ))}
                {schoolNames.length === 0 && <span className="text-mute">{t(".no_school")}</span>}
              </dd>
            </div>
          </dl>
        </Card>
        <Figures {...cashbox} />
        <Remittances remittances={remittances} />
        <Batches batches={batches} />
      </div>
    </Shell>
  )
}

function Figures({ issuedCount, activatedCount, cancelledCount, inCirculation, remittedXof, dueXof }: RelayPointModel["cashbox"]) {
  const figures = [
    [t(".figures.issued"), issuedCount],
    [t(".figures.activated"), activatedCount],
    [t(".figures.cancelled"), cancelledCount],
    [t(".figures.in_circulation"), inCirculation],
    [t(".figures.remitted"), money(remittedXof)],
  ] as const
  return (
    <Card title={t(".cashbox")} id="relay_point_cashbox">
      <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-mute">{label}</dt>
            <dd className="text-lg font-medium tabular-nums text-ink">{value}</dd>
          </div>
        ))}
        <div>
          <dt className="text-xs text-mute">{t(".figures.due")}</dt>
          <dd id="relay_point_due" className={cx("text-lg font-medium tabular-nums", dueXof > 0 ? "text-error" : "text-success")}>
            {money(dueXof)}
          </dd>
        </div>
      </dl>
    </Card>
  )
}

/** Un tableau de la fiche, ou son état vide. */
const Listing = ({ title, empty, head, id, rows }: { title: string; empty: string; head: ReactNode; id: string; rows: ReactNode[] }) => (
  <Card title={title}>
    {rows.length === 0 ? (
      <EmptyState title={empty} icon="banknotes" />
    ) : (
      <div className="relative">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{title}</caption>
          <thead className="border-b border-line text-xs text-mute">
            <tr>{head}</tr>
          </thead>
          <tbody id={id} className="divide-y divide-line">
            {rows}
          </tbody>
        </table>
      </div>
    )}
  </Card>
)

const Remittances = ({ remittances }: Pick<RelayPointModel, "remittances">) => (
  <Listing
    title={t(".remittances")}
    empty={t(".no_remittance")}
    id="relay_point_remittances"
    head={
      <>
        <th scope="col" className="py-3 pr-4 font-medium">
          {t(".remittance_columns.date")}
        </th>
        <th scope="col" className="px-4 py-3 text-right font-medium">
          {t(".remittance_columns.amount")}
        </th>
        <th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">
          {t(".remittance_columns.reference")}
        </th>
        <th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">
          {t(".remittance_columns.reason")}
        </th>
      </>
    }
    rows={remittances.map(({ publicId, receivedOn, amountXof, reference, reason }) => {
      const details = [reference, reason].filter(Boolean).join(" · ")
      return (
        <tr key={publicId} id={`remittance_${publicId}`}>
          <td className="py-3 pr-2 md:pr-4">
            {long(receivedOn)}
            {/* Au téléphone, la référence et le motif passent sous la date : les colonnes ne tiennent pas. */}
            {details && <span className="mt-1 block text-xs text-mute md:hidden">{details}</span>}
          </td>
          <td className="px-2 py-3 text-right whitespace-nowrap tabular-nums md:px-4">{money(amountXof)}</td>
          <td className="hidden px-4 py-3 md:table-cell">{reference}</td>
          <td className="hidden px-4 py-3 md:table-cell">{reason}</td>
        </tr>
      )
    })}
  />
)

const Batches = ({ batches }: Pick<RelayPointModel, "batches">) => (
  <Listing
    title={t(".batches")}
    empty={t(".no_batch")}
    id="card_batches"
    head={
      <>
        <th scope="col" className="py-3 pr-4 font-medium">
          {t(".columns.date")}
        </th>
        <th scope="col" className="px-2 py-3 text-right font-medium md:px-4">
          {t(".columns.quantity")}
        </th>
        <th scope="col" className="px-2 py-3 text-right font-medium md:px-4">
          {t(".columns.price")}
        </th>
        <th scope="col" className="px-2 py-3 md:px-4">
          <span className="sr-only">{t(".columns.actions")}</span>
        </th>
      </>
    }
    rows={batches.map(({ publicId, createdOn, quantity, unitPriceXof }) => (
      <tr key={publicId} id={`card_batch_${publicId}`}>
        <td className="py-3 pr-2 md:pr-4">{long(createdOn)}</td>
        <td className="px-2 py-3 text-right tabular-nums md:px-4">{quantity}</td>
        <td className="px-2 py-3 text-right whitespace-nowrap tabular-nums md:px-4">
          {unitPriceXof === 0 ? t(".offered") : t(".price", { amount: thousands(unitPriceXof) })}
        </td>
        <td className="px-2 py-3 text-right md:px-4">
          <A
            href={`/teams/lots/${publicId}/planche`}
            preload={false}
            className="inline-flex min-h-tap items-center gap-2 text-brand-strong"
          >
            <Icon name="printer" size="sm" />
            {t(".print")}
          </A>
        </td>
      </tr>
    ))}
  />
)
