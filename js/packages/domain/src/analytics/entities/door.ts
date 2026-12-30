const ALL = ["subscribe", "littera", "composa", "homework_ci"] as const

/** Portes « Bientôt disponible » (S'abonner, Littera, Composa, Devoirs CI) : valeurs de la propriété feature de feature_interest. */
export type Door = (typeof ALL)[number]

export const Door = {
  ALL,
  isValid: (key: unknown): key is Door => ALL.some((door) => door === key),
}
