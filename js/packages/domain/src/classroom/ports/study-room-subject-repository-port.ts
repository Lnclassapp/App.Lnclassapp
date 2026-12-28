import type { StudyRoomWindow } from "../entities/study-room-window.ts"

export interface StudyRoomSubjectState {
  readonly window: StudyRoomWindow
  readonly frozen: boolean
}

/** Sans module de port en Rails : le contrat de Repositories::Classroom::StudyRoomSubjectRepository. */
export interface StudyRoomSubjectRepositoryPort {
  /** Sous le verrou de la séance ; null si elle n'existe pas. */
  locked<T>(input: { sessionId: number }, block: (state: StudyRoomSubjectState | null) => Promise<T>): Promise<T>
  freeze(input: { sessionId: number; at: Date }): Promise<void>
}
