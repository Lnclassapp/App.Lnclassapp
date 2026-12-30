import type { Result } from "../../shared/result.ts"

export type StudyRoomPilotScope = "level" | "classroom"

/** Sans module de port en Rails : le contrat de Repositories::Classroom::StudyRoomPilotRepository. */
export interface StudyRoomPilotRepositoryPort {
  /** key : slug du niveau ou public_id de la classe ; cible inconnue : not_found. Écrit et trace seulement un vrai changement. */
  set(input: { scope: StudyRoomPilotScope; key: string; enabled: boolean; actorId: number }): Promise<Result>
}
