const TEN_DIGITS = /^\d{10}$/

export const MaskedContact = {
  TEN_DIGITS,

  /** null si ce n'est pas exactement 10 chiffres : jamais un masque partiel. */
  of(contact: string | null): string | null {
    if (contact === null || !TEN_DIGITS.test(contact)) return null
    return `${contact.slice(0, 2)} ${contact.slice(2, 4)} ${contact[4]}• •• ${contact.slice(8)}`
  },

  /** Les deux derniers chiffres, pour l'étiquette d'accessibilité « Numéro se terminant par … ». */
  lastTwo: (contact: string | null): string | null => (contact !== null && TEN_DIGITS.test(contact) ? contact.slice(-2) : null),
}
