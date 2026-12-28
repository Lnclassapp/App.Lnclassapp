import { useState } from "react"
import type { CancellableCardModel, CardCancellationModel, RefusedCancellation } from "#contracts/teams/billing/card-cancellations.ts"
import billing from "#i18n/generated/teams/billing_cashbox.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Refusal } from "#web/screens/billing/refusal.tsx"
import { CardLookup } from "../card-lookup.tsx"

const t = scope(billing, "teams.billing.card_cancellations.show")

/** CancelCard::REASON_MAX ; le use case, lui, reste au serveur. */
const REASON_MAX = 200

const isRefused = (data: unknown): data is RefusedCancellation => typeof data === "object" && data !== null && "card" in data

/** Annuler une carte remise, trouvée par son numéro ; une carte activée ne s'annule pas. */
export function CardCancellation(page: CardCancellationModel) {
  const [refused, setRefused] = useState<{ before: unknown; data: RefusedCancellation; attempt: number } | null>(null)
  // Le refus rend la carte à jour ; il s'efface dès qu'une autre carte est cherchée.
  const refusal = refused?.before === page.card ? refused : null
  const card = refusal ? refusal.data.card : page.card
  const error = refusal ? refusal.data.errors.base[0] : page.error
  return (
    <Shell title={t(".page_title")} navKey="billing">
      <PageHeader
        title={card ? t(".title", { serial: card.serialLabel }) : t(".title_blank")}
        back={{ label: t(".back"), href: "/teams/caisse" }}
      />
      <div className="max-w-xl space-y-6">
        {error && <Refusal>{error}</Refusal>}
        {card ? (
          <>
            <Details card={card} />
            {card.state === "issued" && (
              // Comme en Rails, le motif refusé n'est pas rendu : chaque refus repart d'un champ vide.
              <CancelForm
                key={refusal?.attempt}
                card={card}
                onRefused={(data) => setRefused({ before: page.card, data, attempt: (refusal?.attempt ?? 0) + 1 })}
              />
            )}
            {card.state === "activated" && <p className="text-sm font-medium text-ink">{t(".activated_notice")}</p>}
          </>
        ) : (
          <Card>
            <CardLookup id="lookup_serial" label={t(".serial_label")} placeholder={t(".serial_placeholder")} submit={t(".find_card")} />
          </Card>
        )}
      </div>
    </Shell>
  )
}

const Details = ({ card }: { card: CancellableCardModel }) => (
  <Card>
    <dl className="grid grid-cols-3 gap-x-6 gap-y-2 text-sm">
      <dt className="text-mute">{t(".fields.serial")}</dt>
      <dd className="col-span-2 font-medium tabular-nums">{t(".serial_value", { serial: card.serialLabel })}</dd>
      <dt className="text-mute">{t(".fields.relay_point")}</dt>
      <dd className="col-span-2 font-medium">{card.relayPointName}</dd>
      <dt className="text-mute">{t(".fields.state")}</dt>
      <dd className="col-span-2 font-medium">{t(`.states.${card.state}`)}</dd>
      {card.state === "cancelled" && (
        <>
          <dt className="text-mute">{t(".fields.reason")}</dt>
          <dd className="col-span-2">{card.cancelReason}</dd>
        </>
      )}
    </dl>
  </Card>
)

const CancelForm = ({ card, onRefused }: { card: CancellableCardModel; onRefused: (data: RefusedCancellation) => void }) => (
  <Card title={t(".form_title")}>
    <ActionForm
      action="/teams/cartes/annuler"
      scope="cancellation"
      className="space-y-5"
      confirm={t(".confirm", { serial: card.serialLabel })}
      onFailure={({ data }) => isRefused(data) && onRefused(data)}
    >
      {({ pending }) => (
        <>
          <input type="hidden" name="serial" id="serial" value={card.serial} autoComplete="off" />
          <div>
            <label htmlFor="cancellation_reason" className="mb-1 block text-sm font-medium text-ink">
              {t(".reason_label")}
            </label>
            <input
              type="text"
              name="cancellation[reason]"
              id="cancellation_reason"
              required
              maxLength={REASON_MAX}
              autoComplete="off"
              placeholder={t(".reason_placeholder")}
              className="block min-h-tap w-full rounded-ln border border-line-strong bg-white px-4 text-base text-ink focus:outline-none focus:ring-4"
            />
          </div>
          <Button type="submit" variant="danger" icon={pending ? undefined : "x-circle"}>
            {t(pending ? ".submitting" : ".submit")}
          </Button>
        </>
      )}
    </ActionForm>
  </Card>
)
