import type { StudyRoomViewer } from "../entities/study-room-viewer.ts"

/**
 * copies : lire les réponses des autres ; ranking : lire le classement des notes sur 20 ; grading : noter ; publishing : publier le
 * corrigé manuel (jamais sur un sujet corrigé seul).
 */
export type StudyRoomResultsGrant = {
  readonly copies: boolean
  readonly ranking: boolean
  readonly grading: boolean
  readonly publishing: boolean
}

type SeenSession = {
  readonly automatic: boolean
  readonly participation: "enrolled" | "removed" | "none"
  readonly organizerId: number | null
  readonly organizerInvitationId: number | null
}

/**
 * Après clôture, les participants non retirés et les correcteurs lisent les copies ; tous les membres non retirés, absents compris,
 * lisent le sujet, le corrigé et le classement ; un participant retiré ne lit rien (ADR-0153).
 */
export const StudyRoomResultsPolicy = {
  /** null quand le lecteur n'a aucun droit sur cette séance. */
  read(viewer: StudyRoomViewer, state: SeenSession): StudyRoomResultsGrant | null {
    const manual = !state.automatic
    if (viewer.grader) return { copies: true, ranking: true, grading: true, publishing: manual }
    if (!viewer.student || state.participation === "removed") return null

    return {
      copies: state.participation === "enrolled",
      ranking: true,
      grading: false,
      publishing: manual && isOrganizer(viewer, state),
    }
  },
}

const isOrganizer = (viewer: StudyRoomViewer, state: SeenSession): boolean =>
  (viewer.userId !== null && viewer.userId === state.organizerId) ||
  (viewer.invitationId !== null && viewer.invitationId === state.organizerInvitationId)
