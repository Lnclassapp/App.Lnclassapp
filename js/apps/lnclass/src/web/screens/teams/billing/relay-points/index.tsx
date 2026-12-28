import type { RelayPointsModel } from "#contracts/teams/billing/relay-points.ts"
import billing from "#i18n/generated/teams/billing_relay_points.ts"
import { scope } from "#i18n/index.ts"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { ModalButton } from "../modal-button.tsx"
import { RelayPointRow } from "./relay-point-row.tsx"

const t = scope(billing, "teams.billing.relay_points.index")
const NEW_PATH = "/teams/points-relais/new"

/** Les points relais, par nom. */
export const RelayPoints = ({ relayPoints }: RelayPointsModel) => (
  <Shell title={t(".page_title")} navKey="billing">
    <PageHeader title={t(".title")} back={{ label: t(".back"), href: "/teams/caisse" }}>
      <ModalButton href={NEW_PATH} icon="plus">
        {t(".new")}
      </ModalButton>
    </PageHeader>
    {relayPoints.length === 0 ? (
      <div className="rounded-card border border-line bg-white p-6 shadow-card">
        <EmptyState
          title={t(".empty_title")}
          description={t(".empty_description")}
          icon="building-storefront"
          action={{ label: t(".empty_action"), href: NEW_PATH, icon: "plus" }}
        />
      </div>
    ) : (
      <div className="relative overflow-x-auto rounded-card border border-line bg-white shadow-card">
        <table className="w-full min-w-2xl text-left text-sm">
          <caption className="sr-only">{t(".title")}</caption>
          <thead className="border-b border-line text-xs text-mute">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">
                {t(".columns.name")}
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                {t(".columns.location")}
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                {t(".columns.phone")}
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                {t(".columns.schools")}
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                {t(".columns.state")}
              </th>
              <th scope="col" className="sticky-actions px-4 py-3">
                <span className="sr-only">{t(".columns.actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody id="relay_points" className="divide-y divide-line">
            {relayPoints.map((relayPoint) => (
              <RelayPointRow key={relayPoint.publicId} {...relayPoint} />
            ))}
          </tbody>
        </table>
      </div>
    )}
  </Shell>
)
