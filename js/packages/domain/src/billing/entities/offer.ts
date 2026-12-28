import type { CalendarDate } from "../../shared/calendar-date.ts"

/** L'offre de lancement (ADR-0126). Les montants sont des francs CFA entiers. */
export const Offer = {
  PRICE_XOF: 10_000,
  VALID_UNTIL: "2027-07-31" as CalendarDate,
  LAUNCH_ON: "2026-11-09" as CalendarDate,
  FREE_DAYS: 7,
  RELAY_COMMISSION_XOF: 200,
  SCHOOL_COMMISSION_XOF: 1_000,
  /**
   * Bêta (décision du porteur, 2026-11-12) : tant que null, ou avant cette date, tout élève a l'accès complet gratuit, sans
   * bandeau ni blocage. Poser une date ferme la bêta : à partir d'elle, chaque élève reçoit ses FREE_DAYS jours gratuits, puis
   * l'abonnement s'applique.
   */
  BETA_ENDS_ON: null as CalendarDate | null,
} as const
