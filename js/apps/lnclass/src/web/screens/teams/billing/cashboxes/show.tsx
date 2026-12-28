import type { CashboxModel } from "#contracts/teams/billing/cashboxes.ts"
import billing from "#i18n/generated/teams/billing_cashbox.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { CardLookup } from "../card-lookup.tsx"
import { ModalButton } from "../modal-button.tsx"
import { Relays } from "./relays.tsx"
import { Schools } from "./schools.tsx"
import { Week } from "./week.tsx"

const t = scope(billing, "teams.billing.cashboxes.show")

/** La caisse de l'équipe : ce que les points relais doivent, et ce que Lnclass doit. */
export const Cashbox = (cashbox: CashboxModel) => (
  <Shell title={t(".page_title")} navKey="billing">
    <PageHeader title={t(".title")}>
      <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
        <ModalButton href="/teams/versements/new" icon="banknotes">
          {t(".remit")}
        </ModalButton>
        <Button href="/teams/points-relais" variant="secondary">
          {t(".relay_points")}
        </Button>
      </div>
    </PageHeader>
    {cashbox.relays.length === 0 ? (
      <EmptyState
        title={t(".empty_title")}
        description={t(".empty_description")}
        icon="banknotes"
        action={{ label: t(".empty_action"), href: "/teams/points-relais/new", icon: "plus" }}
      />
    ) : (
      <div className="space-y-6">
        <Week cashbox={cashbox} />
        <Relays relays={cashbox.relays} />
        <Schools schools={cashbox.schools} />
        <Card title={t(".cancel_title")} subtitle={t(".cancel_subtitle")}>
          <CardLookup
            id="cancel_serial"
            label={t(".serial_label")}
            placeholder={t(".serial_placeholder")}
            submit={t(".find_card")}
            variant="secondary"
          />
        </Card>
      </div>
    )}
  </Shell>
)
