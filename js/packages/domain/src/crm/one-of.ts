/** Une valeur saisie appartient-elle à une liste fermée ? */
export const isOneOf = <T extends string>(allowed: readonly T[], value: unknown): value is T =>
  (allowed as readonly unknown[]).includes(value)
