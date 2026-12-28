import { type CalendarDate, daysBetween } from "../../shared/calendar-date.ts"
import { Offer } from "./offer.ts"

export type AccessStatus = "beta" | "free" | "subscribed" | "blocked"
type AccessFields = { status: AccessStatus; daysLeft: number | null; subscribedUntil: CalendarDate | null }

/** L'accès d'un élève : calculé, jamais stocké (ADR-0126 §4.5). */
export class Access {
  readonly status: AccessStatus
  readonly daysLeft: number | null
  readonly subscribedUntil: CalendarDate | null

  constructor({ status, daysLeft, subscribedUntil }: AccessFields) {
    this.status = status
    this.daysLeft = daysLeft
    this.subscribedUntil = subscribedUntil
  }

  /**
   * betaEndsOn : null ou pas encore atteinte, la bêta est ouverte. Un abonné reste abonné (sa date reste affichée). Après la
   * bêta, les jours gratuits partent au plus tôt de sa fin.
   */
  static for(input: {
    accountCreatedOn: CalendarDate
    today: CalendarDate
    subscribedUntil: CalendarDate | null
    betaEndsOn?: CalendarDate | null
  }): Access {
    const { accountCreatedOn, today, subscribedUntil, betaEndsOn = Offer.BETA_ENDS_ON } = input
    if (subscribedUntil !== null && subscribedUntil >= today) return new Access({ status: "subscribed", daysLeft: null, subscribedUntil })
    if (betaEndsOn === null || today < betaEndsOn) return new Access({ status: "beta", daysLeft: null, subscribedUntil: null })

    const startsOn = [accountCreatedOn, Offer.LAUNCH_ON, betaEndsOn].sort().at(-1) ?? betaEndsOn
    const daysLeft = Offer.FREE_DAYS - daysBetween(startsOn, today)
    return daysLeft > 0
      ? new Access({ status: "free", daysLeft, subscribedUntil: null })
      : new Access({ status: "blocked", daysLeft: 0, subscribedUntil: null })
  }

  /** Hors élève (enseignant, direction, équipe) ou compte inconnu : jamais bloqué. */
  static unrestricted(): Access {
    return new Access({ status: "subscribed", daysLeft: null, subscribedUntil: null })
  }

  get isBlocked(): boolean {
    return this.status === "blocked"
  }

  /** Gratuit ou bloqué : l'élève est invité à s'abonner (bandeau de l'accueil). Ni en bêta, ni abonné. */
  get isSubscriptionPending(): boolean {
    return this.status === "free" || this.status === "blocked"
  }
}
