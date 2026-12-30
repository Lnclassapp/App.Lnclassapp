import type { EventName } from "./event.ts"
import { Feature } from "./feature.ts"

// Hors liste, volontairement : study_room_reported (un signalement n'est pas un usage), push_sent (envoi du système),
// push_opted_out (le contraire d'un usage), exercise_abandoned (déjà couvert par exercise_started).
const EVENTS: Readonly<Record<Feature, readonly EventName[]>> = {
  assignments: ["assignment_created", "followup_viewed", "reminder_sent", "remediation_assigned"],
  practice: ["exercise_started", "exercise_completed", "correction_opened"],
  revision_sheets: ["revision_sheet_opened", "notion_practice_started", "notion_practice_completed"],
  study_rooms: ["study_room_created", "study_room_joined", "study_room_session_completed"],
  offline_copies: ["offline_copy_downloaded", "offline_copy_synced"],
  notifications: ["push_opened"],
  announcements: ["announcement_published", "announcement_viewed"],
}

const FEATURE_OF: Readonly<Record<string, Feature>> = Object.fromEntries(
  Feature.ALL.flatMap((feature) => EVENTS[feature].map((name) => [name, feature])),
)

/** Quel événement du journal compte comme un usage de quelle fonctionnalité : une seule par événement. */
export const FeatureCatalog = {
  EVENTS,
  FEATURE_OF,
  /** null pour un événement qui n'est l'usage d'aucune fonctionnalité. */
  featureFor: (eventName: string | null): Feature | null =>
    eventName !== null && Object.hasOwn(FEATURE_OF, eventName) ? (FEATURE_OF[eventName] ?? null) : null,
  eventsFor(feature: Feature): readonly EventName[] {
    if (!Object.hasOwn(EVENTS, feature)) throw new Error(`fonctionnalité inconnue : ${feature}`)
    return EVENTS[feature]
  },
}
