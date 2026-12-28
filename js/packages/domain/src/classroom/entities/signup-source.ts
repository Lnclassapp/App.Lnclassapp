const ALL = ["qr", "student_invite", "teacher_link", "code", "cold"] as const

export type SignupSource = (typeof ALL)[number]

/** Les cinq sources d'une inscription élève (ADR attribution-des-inscriptions-eleves §4.2). */
export const SignupSource = {
  QR: "qr",
  STUDENT_INVITE: "student_invite",
  TEACHER_LINK: "teacher_link",
  CODE: "code",
  COLD: "cold",
  ALL,
  /** Valeur du paramètre s du lien. */
  QR_TAG: "qr",

  /** Depuis la voie d'arrivée, l'étiquette du QR et l'invitant. */
  resolve({ via, qr, inviterId }: { via: string | null; qr: boolean; inviterId: number | null }): SignupSource {
    if (via === "code") return "code"
    if (via !== "link") return "cold"
    if (inviterId !== null) return "student_invite"
    return qr ? "qr" : "teacher_link"
  },
} as const
