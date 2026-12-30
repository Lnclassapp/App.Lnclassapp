/** Qui lit les rendus d'une séance : un compte (élève ou professeur affecté) ou l'invitation d'un professeur ; grader : un correcteur. */
export type StudyRoomViewer = {
  readonly userId: number | null
  readonly invitationId: number | null
  readonly student: boolean
  readonly grader: boolean
}
