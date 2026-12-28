const ALL = ["assignments", "practice", "revision_sheets", "study_rooms", "offline_copies", "notifications", "announcements"] as const

/** Les sept fonctionnalités mesurées par l'écran « Fonctionnalités » du Cockpit. */
export type Feature = (typeof ALL)[number]

export const Feature = {
  ALL,
  isValid: (key: unknown): key is Feature => ALL.some((feature) => feature === key),
}
