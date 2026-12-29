import { useState } from "react"
import type { RefusedActivation } from "#contracts/billing/activations.ts"
import type { SubscriptionModel } from "#contracts/billing/subscriptions.ts"
import subscriptions from "#i18n/generated/billing/subscriptions.ts"
import { scope } from "#i18n/index.ts"
import { Alert } from "#web/components/alert.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { ActivationForm } from "./activation-form.tsx"
import { Status } from "./status.tsx"
import { WhereToBuy } from "./where-to-buy.tsx"

const t = scope(subscriptions, "billing.subscriptions.show")

/** Mon abonnement : une seule page pour l'invitation, la saisie du code et le reçu. */
export function Subscription(page: SubscriptionModel) {
  const [refused, setRefused] = useState<{ before: unknown; page: RefusedActivation } | null>(null)
  // Le refus rend la page à jour ; il s'efface dès que la page est relue.
  const refusal = refused?.before === page.access ? refused.page : null
  const { access, relayPoints } = refusal ?? page
  return (
    <Shell title={t(".title")}>
      <PageHeader title={t(".title")} back={{ label: t(".back"), href: "/students" }} />
      <div className="mx-auto w-full max-w-180 space-y-6">
        <Status access={access} />
        {access.status === "subscribed" ? (
          // Déjà abonné qui saisit une 2e carte : pas de formulaire, mais le refus est dit.
          refusal && <Alert messages={refusal.errors.code} />
        ) : (
          <>
            <WhereToBuy relayPoints={relayPoints} />
            <ActivationForm onRefused={(next) => setRefused({ before: page.access, page: next })} />
          </>
        )}
      </div>
    </Shell>
  )
}
