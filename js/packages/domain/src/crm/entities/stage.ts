import { addDays, type CalendarDate } from "../../shared/calendar-date.ts"
import { isOneOf } from "../one-of.ts"

const ACTIVE_WINDOW = 14 // jours
// Les quatre jugements de l'équipe, seuls saisissables ; « Inscrite » et « Active » sont des faits d'usage.
const TYPEABLE = ["prospect", "demo_done", "subscribed", "lost"] as const
const DISPLAYED = ["prospect", "demo_done", "registered", "active", "subscribed", "lost"] as const
const COMPUTED = ["registered", "active"] as const
export type TypeableStage = (typeof TYPEABLE)[number]
export type DisplayedStage = (typeof DISPLAYED)[number]

/** Étape affichée d'une école, calculée en croisant l'étape saisie et l'usage réel. */
export const Stage = {
  ACTIVE_WINDOW,
  TYPEABLE,
  DISPLAYED,
  COMPUTED,

  /** Priorité : Abonnée, Active, Perdue, Inscrite, Démo faite, Prospect. */
  resolve(input: {
    saved: string | null
    accountsCount: number
    lastActivityOn: CalendarDate | null
    today: CalendarDate
  }): DisplayedStage {
    const { saved, accountsCount, lastActivityOn, today } = input
    if (saved === "subscribed") return "subscribed"
    if (lastActivityOn !== null && lastActivityOn > addDays(today, -ACTIVE_WINDOW)) return "active"
    if (saved === "lost") return "lost"
    if (accountsCount > 0) return "registered"
    return saved === "demo_done" ? "demo_done" : "prospect"
  },

  isComputed: (stage: string): boolean => isOneOf(COMPUTED, stage),
}
