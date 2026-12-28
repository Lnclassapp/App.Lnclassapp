import type { Actor } from "@lnclass/domain/identity/entities/actor"

/**
 * L'enseignant et son établissement courant (ADR-0094 §4.6) : deux « 6ème 1 » ne se côtoient jamais. La garde `roles("teacher")` a
 * déjà renvoyé celui qui n'en a pas à son écran d'attente.
 */
export function teacherScope({ userId, schoolId }: Actor): { teacherId: number; schoolId: number } {
  if (schoolId === null) throw new Error("teacherScope demande un enseignant rattaché à un établissement")
  return { teacherId: userId, schoolId }
}
