const MIN_SESSIONS = 20
const WEAK_CORRECT_PERCENT = 30
const HIGH_ABANDONMENT_PERCENT = 30

/** Règles figées de l'onglet « Contenus » : quand un exercice est « à corriger », ce qu'est une séance perdue. */
export const ContentRules = {
  /** Un exercice fait moins de 20 fois sur la période n'est jamais jugé : trop peu de séances. */
  MIN_SESSIONS,
  /** Moins de 30 % de bonnes réponses : la question échoue plus qu'une réponse au hasard ne le ferait. */
  WEAK_CORRECT_PERCENT,
  /** Plus de 30 % de séances abandonnées : l'exercice est trop long ou illisible. */
  HIGH_ABANDONMENT_PERCENT,
  /** Une séance encore ouverte n'a pas dit son issue. */
  CLOSED_STATUSES: ["completed", "abandoned"],

  /** Pourcentage (0 à 100) ; null sans dénominateur, jamais 0 %. */
  rate: (part: number, whole: number | null): number | null => (whole !== null && whole > 0 ? (100 * part) / whole : null),

  isLowCorrectRate: (rate: number | null): boolean => rate !== null && rate < WEAK_CORRECT_PERCENT,

  isHighAbandonmentRate: (rate: number | null): boolean => rate !== null && rate > HIGH_ABANDONMENT_PERCENT,

  isWeak: (input: { sessions: number; correctRate: number | null; abandonmentRate: number | null }): boolean =>
    input.sessions >= MIN_SESSIONS &&
    (ContentRules.isLowCorrectRate(input.correctRate) || ContentRules.isHighAbandonmentRate(input.abandonmentRate)),

  /** Une séance perdue : abandonnée, ou terminée sous 30 % de réussite. */
  isLostSession: ({ status, scorePercent }: { status: string; scorePercent: number | null }): boolean =>
    status === "abandoned" || (status === "completed" && scorePercent !== null && scorePercent < WEAK_CORRECT_PERCENT),
}
