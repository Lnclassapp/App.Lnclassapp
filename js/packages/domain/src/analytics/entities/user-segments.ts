const SEGMENTS = ["new_7d", "active", "inactive_14d", "never_active", "heavy"] as const
export type UserSegment = (typeof SEGMENTS)[number]

/** Les cinq segments de l'onglet « Utilisateurs » du Cockpit et leurs seuils figés. */
export const UserSegments = {
  SEGMENTS,
  /** Gros utilisateur : au moins 10 jours actifs sur les 30 derniers. */
  HEAVY_DAYS: 10,
  /** Actif : vu dans les 7 derniers jours. */
  ACTIVE_WINDOW: 7,
  /** Inactif : pas vu depuis 14 jours ou plus. */
  INACTIVE_AFTER: 14,
  /** Nouveau : inscrit dans les 7 derniers jours. */
  NEW_WINDOW: 7,
  /** Jamais activé : inscrit il y a 90 jours au plus et jamais vu actif. */
  NEVER_ACTIVE_MAX_AGE: 90,
  /** Faits écrits au nom d'une personne sans qu'elle ait rien fait : ils ne font pas un jour actif. */
  PASSIVE_EVENTS: ["push_sent"],
  /** Texte du navigateur → segment connu, ou null. */
  parse: (text: unknown): UserSegment | null => SEGMENTS.find((segment) => segment === text) ?? null,
} as const
