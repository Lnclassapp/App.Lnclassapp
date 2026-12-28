import type { Access } from "../entities/access.ts"

/** L'accès d'un élève, lu par les use cases qui démarrent un exercice ou vérifient une fiche. */
export interface StudentAccessPort {
  /** Jamais bloqué hors élève. */
  call(input: { studentId: number; at: Date }): Promise<Access>
}
