import type { StudyRoomWindow } from "../entities/study-room-window.ts"
import type { StudyRoomJson } from "./study-room-results-repository-port.ts"

export interface StudyRoomCopyState {
  readonly window: StudyRoomWindow
  readonly participant: boolean
  readonly closed: boolean
  /** 0 sans copie. */
  readonly revision: number
  readonly questionKeys: readonly string[]
}

/** Sans module de port en Rails : le contrat de Repositories::Classroom::StudyRoomCopyRepository. */
export interface StudyRoomCopyRepositoryPort {
  /** Sous le verrou de la séance ; null sans séance ou sans sujet figé. */
  locked<T>(input: { sessionId: number; studentId: number }, block: (state: StudyRoomCopyState | null) => Promise<T>): Promise<T>
  store(input: { sessionId: number; studentId: number; revision: number; answers: StudyRoomJson; at: Date }): Promise<void>
}
