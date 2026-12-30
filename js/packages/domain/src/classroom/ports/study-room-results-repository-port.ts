import type { StudyRoomViewer } from "../entities/study-room-viewer.ts"
import type { StudyRoomWindow } from "../entities/study-room-window.ts"

/** Une question figée et sa correction, telles qu'écrites en base (jsonb, clés de Rails). */
export type StudyRoomJson = Readonly<Record<string, unknown>>

export type StudyRoomParticipation = "enrolled" | "removed" | "none"

/** La séance vue par un lecteur : fenêtre, participation, organisateur, sujet figé, corrigé publié, élève visé inscrit. */
export interface StudyRoomResultsState {
  readonly window: StudyRoomWindow
  readonly participation: StudyRoomParticipation
  readonly organizerId: number | null
  readonly organizerInvitationId: number | null
  /** Le sujet est figé. */
  readonly subject: boolean
  /** Sujet tiré d'un cours : il se corrige seul. */
  readonly automatic: boolean
  readonly keyPublished: boolean
  readonly targetEnrolled: boolean
  readonly questionKeys: readonly string[]
}

export interface StudyRoomCopyRow {
  readonly studentId: number
  readonly publicId: string
  readonly firstName: string
  readonly lastName: string
  readonly answers: StudyRoomJson
}

export interface StudyRoomGradeRow {
  readonly mark: number | null
  readonly questionPoints: Readonly<Record<string, number>>
  readonly comment: string | null
}

export interface StudyRoomLoaded {
  readonly questions: readonly StudyRoomJson[]
  /** Clé de question → correction. */
  readonly corrections: Readonly<Record<string, StudyRoomJson>>
  readonly copies: readonly StudyRoomCopyRow[]
  readonly keyEntries: Readonly<Record<string, string>>
  /** Par studentId. */
  readonly grades: ReadonlyMap<number, StudyRoomGradeRow>
}

type Seen = { sessionId: number; viewer: StudyRoomViewer; targetStudentId?: number | null }

export interface StudyRoomResultsRepositoryPort {
  /** null si la séance n'existe pas. */
  state(input: Seen): Promise<StudyRoomResultsState | null>
  /** Comme `state`, sous le verrou de la séance : les écritures se décident au même instant que la clôture. */
  locked<T>(input: Seen, block: (state: StudyRoomResultsState | null) => Promise<T>): Promise<T>
  /** Les questions, les copies des participants non retirés, la correction (corrections: true, sinon {}), le corrigé manuel et les notes de tous. */
  load(input: { sessionId: number; corrections: boolean }): Promise<StudyRoomLoaded>
  publishKey(input: { sessionId: number; entries: Readonly<Record<string, string>>; viewer: StudyRoomViewer; at: Date }): Promise<void>
  /**
   * mark : la somme des points sur 20 ; questionPoints : { q1: 6.5 } ; tous deux null quand aucune marque n'est soumise : seule
   * l'appréciation s'écrit, la note déjà donnée reste.
   */
  storeGrade(input: {
    sessionId: number
    studentId: number
    mark: number | null
    questionPoints: Readonly<Record<string, number>> | null
    comment: string | null
    viewer: StudyRoomViewer
  }): Promise<void>
}
