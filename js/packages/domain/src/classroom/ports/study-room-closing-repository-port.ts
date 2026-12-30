import type { StudyRoomWindow } from "../entities/study-room-window.ts"

export interface StudyRoomClosingState {
  readonly window: StudyRoomWindow
  readonly closed: boolean
}

/** Un élève qui a rendu une copie : de quoi écrire study_room_session_completed (genre et taille de la salle, jamais le titre). */
export interface StudyRoomCompletion {
  readonly studentId: number
  readonly schoolId: number | null
  readonly classroomId: number | null
  readonly kind: "classroom" | "private"
  readonly size: number
}

/** Sans module de port en Rails : le contrat de Repositories::Classroom::StudyRoomClosingRepository. */
export interface StudyRoomClosingRepositoryPort {
  /** Sous le verrou de la séance ; null si elle n'existe pas. */
  locked<T>(input: { sessionId: number }, block: (state: StudyRoomClosingState | null) => Promise<T>): Promise<T>
  /** Un élément par élève qui a une copie de la séance (rendue avant l'échéance ou figée à l'échéance). */
  close(input: { sessionId: number; at: Date }): Promise<readonly StudyRoomCompletion[]>
}
