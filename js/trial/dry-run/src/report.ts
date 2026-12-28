import type { Devices, StudyRooms, WeeklyStudents } from "./readings.ts"
import type { SecretCounts } from "./secrets.ts"
import type { PinCounts, SessionCounts } from "./shapes.ts"

export type Step = "settings" | "connection" | "cards" | "totp" | "sessions" | "pins" | "readings" | "unexpected"

/** Tout ce qui sort du serveur. Que des nombres, des dates de semaine et des noms de versions. */
export type Report =
  | { status: "error"; step: Step; code: string }
  | {
      /** nothing_to_check : copie vide. Elle ne prouve rien, donc ce n'est pas un succès. */
      status: "ok" | "unreadable" | "nothing_to_check"
      cards: SecretCounts & { same_ciphertext: number }
      totp: SecretCounts
      sessions: SessionCounts
      pins: PinCounts
      readings: { weekly_students: WeeklyStudents; study_rooms: StudyRooms; student_devices: Devices }
    }

/** Une erreur prévue, dont le code est écrit ici et ne vient jamais des données. */
export class DryRunError extends Error {
  readonly code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

/** Le code seulement (« 42P01 », « ECONNREFUSED »), jamais le message : PostgreSQL y recopie des valeurs. */
export const errorCode = (error: unknown): string => {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined
  if (error instanceof DryRunError) return error.code
  return typeof code === "string" && /^([0-9A-Z]{5}|E[A-Z]{3,20})$/.test(code) ? code : "UNKNOWN"
}
