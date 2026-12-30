/** Défaut à confirmer par le porteur (ADR-0063). */
const THRESHOLD = 3

export const Ambassador = {
  THRESHOLD,
  isAmbassador: ({ referredCount }: { referredCount: number }): boolean => referredCount >= THRESHOLD,
}
