import type { ActivationCard } from "@lnclass/domain/billing/entities/activation-card"
import { CancelCard } from "@lnclass/domain/billing/use-cases/cancel-card"
import type { Failure } from "@lnclass/domain/shared/result"
import {
  type CancellableCardModel,
  CardCancellationBody,
  type CardCancellationModel,
  CardCancellationQuery,
  type RefusedCancellation,
} from "#contracts/teams/billing/card-cancellations.ts"
import { t } from "#i18n/server.ts"
import { cardRepository } from "#server/api/billing/cards.ts"
import { readJson, readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { redirectTo } from "#server/http/responses.ts"
import { CashboxQuery } from "#server/infrastructure/billing/queries/cashbox-query.ts"
import { billingDependencies } from "./dependencies.ts"

const TEXTS = "teams.billing.card_cancellations"
const SERIAL_DIGITS = 9
/** Aucune carte ne porte ce numéro. */
const NO_SERIAL = 0

/** « N° 000021 », « 21 » : les chiffres seuls, bornés ; null sans chiffre. */
function serialOf(typed: string | undefined): number | null {
  const digits = (typed ?? "").replace(/\D/g, "").slice(0, SERIAL_DIGITS)
  return digits === "" ? null : Number(digits)
}

async function findCard(serial: number | null): Promise<CancellableCardModel | null> {
  const card = serial === null ? null : await cardRepository().findBySerial({ serial })
  return card === null ? null : toModel(card)
}

async function toModel({ serial, serialLabel, relayPointId, state, cancelReason }: ActivationCard): Promise<CancellableCardModel> {
  const relayPoint = (await new CashboxQuery().relayPoints()).find(({ id }) => id === relayPointId)
  return { serial: serial ?? NO_SERIAL, serialLabel, relayPointName: relayPoint?.name ?? null, state, cancelReason }
}

const notFoundText = (): string => t(`${TEXTS}.errors.not_found`)

function refusalText({ code, errors }: Failure): string {
  const fallback = t(`errors.codes.${code}`)
  const key = Object.values(errors).flat()[0]
  return typeof key === "string" ? t(`${TEXTS}.errors.${key}`, { default: fallback }) : fallback
}

export default (router: Router): void => {
  router.get("/api/teams/cartes/annuler", team(), async (c) => {
    const { serial: typed = "" } = readQuery(c, CardCancellationQuery)
    if (typed.trim() === "") return c.json<CardCancellationModel>({ card: null, error: null })
    const card = await findCard(serialOf(typed))
    // Un numéro inconnu garde la page et son champ, avec le statut 404 de Rails.
    if (card === null) return c.json<CardCancellationModel>({ card, error: notFoundText() }, 404)
    return c.json<CardCancellationModel>({ card, error: null })
  })

  router.post("/api/teams/cartes/annuler", team(), async (c) => {
    const { serial: typed, reason = null } = await readJson(c, CardCancellationBody)
    const serial = serialOf(typed)
    const cancelCard = new CancelCard({ cards: cardRepository(), ...billingDependencies() })
    const result = await cancelCard.call({ actor: c.var.actor, serial: serial ?? NO_SERIAL, reason })
    if (result.ok) {
      const notice = t(`${TEXTS}.create.cancelled`, { serial: String(serial ?? "").padStart(6, "0") })
      return redirectTo(c, "/teams/caisse", { notice })
    }
    const card = await findCard(serial)
    if (card === null) return c.json<RefusedCancellation>({ card, errors: { base: [notFoundText()] } }, 404)
    return c.json<RefusedCancellation>({ card, errors: { base: [refusalText(result)] } }, 422)
  })
}
