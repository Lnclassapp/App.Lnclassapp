const FORMAT = /^0[157]\d{8}$/

export const Contact = {
  FORMAT,

  /** Le numéro à 10 chiffres, sans indicatif ; null s'il est hors format. */
  normalize(raw: string | null | undefined): string | null {
    let digits = (raw ?? "").replace(/\D/g, "")
    if (digits.length === 15 && digits.startsWith("00225")) digits = digits.slice(5)
    if (digits.length === 13 && digits.startsWith("225")) digits = digits.slice(3)
    return FORMAT.test(digits) ? digits : null
  },

  /** Minimisation (ADR-0062) : un écran d'agrégats ne montre que les deux premiers et les deux derniers chiffres. */
  mask(contact: string | null): string | null {
    return contact === null || contact.trim() === "" ? null : `${contact.slice(0, 2)} •• •• •• ${contact.slice(-2)}`
  },
}
