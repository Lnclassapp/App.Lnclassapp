import type { ExerciseSession, NewExerciseSession } from "../entities/exercise-session.ts"
import type { QuestionAttempt } from "../entities/question-attempt.ts"

/**
 * Une tentative d'une copie à enregistrer. blankResponses et blankResults : la réponse et le verdict de chaque case, dans
 * l'ordre des cases ; absents ou vides pour une question à une seule case (ADR-0120 questions à plusieurs cases §4).
 */
export type CopyAttempt = {
  readonly questionId: number
  readonly selectedAnswerIds: readonly number[]
  readonly responseText: string | null
  readonly correct: boolean
  readonly unanswered: boolean
  readonly blankResponses?: readonly string[]
  readonly blankResults?: readonly boolean[]
}

export interface ExerciseSessionRepositoryPort {
  /** lock: true = verrou (SELECT … FOR UPDATE), dans une transaction. */
  findByPublicId(input: { publicId: string; lock?: boolean }): Promise<ExerciseSession | null>
  /** Session ouverte de l'élève sur l'exercice. */
  startedFor(input: { studentId: number; exerciseId: number }): Promise<ExerciseSession | null>
  /**
   * Une session started existe déjà (index partiel) : la renvoie. Jamais null (violation d'unicité sans session ouverte à
   * renvoyer : l'erreur remonte).
   */
  start(input: { session: NewExerciseSession }): Promise<ExerciseSession>
  /** → true */
  abandon(input: { id: number; at: Date }): Promise<boolean>
  /**
   * Insère la tentative et met à jour answered_count, correct_count, progress_percent.
   * responseText : texte saisi (trous, nombre, ADR-0091), selectedAnswerIds vide alors.
   */
  recordAttempt(input: {
    sessionId: number
    questionId: number
    selectedAnswerIds: readonly number[]
    correct: boolean
    at: Date
    responseText?: string | null
  }): Promise<"recorded" | "duplicate">
  /**
   * Enregistre les tentatives d'une copie, une par question, avec les compteurs de la session.
   * → duplicate : une tentative existait déjà pour cette session.
   */
  recordCopy(input: { sessionId: number; attempts: readonly CopyAttempt[]; at: Date }): Promise<"ok" | "duplicate">
  /**
   * Enregistre l'ouverture de l'indice d'une question dans la copie en cours : ajoute questionId à hintedQuestionIds seulement
   * s'il n'y est pas, sous le verrou de la session (dix ouvertures donnent une seule mention).
   */
  recordHint(input: { sessionId: number; questionId: number }): Promise<"recorded" | "already_opened">
  attempts(input: { sessionId: number }): Promise<QuestionAttempt[]>
  /**
   * Les fins des 3 dernières copies terminées de l'élève sur l'exercice, toutes sortes confondues, de la plus récente à la plus
   * ancienne ; les copies abandonnées ou en cours n'y sont pas (ADR-0115, RestartPause).
   */
  recentCompletions(input: { studentId: number; exerciseId: number }): Promise<Date[]>
  /**
   * Comme recentCompletions, pour plusieurs exercices en une requête (l'accueil) : les `limit` dernières fins par exercice
   * (RestartPause.STREAK par défaut). Un exercice sans copie terminée n'a pas de clé.
   */
  recentCompletionsByExercise(input: { studentId: number; exerciseIds: readonly number[]; limit?: number }): Promise<Map<number, Date[]>>
  /**
   * Enregistre en une transaction une copie rendue hors ligne : la session déjà terminée (completed, avec score, compteurs,
   * startedAt et completedAt bornés), ses tentatives, l'identifiant tiré sur l'appareil et l'heure de réception. L'index unique
   * (student_id, client_copy_id) rend l'envoi rejoué sans effet. → duplicate : cet élève a déjà cette copie, rien n'est écrit.
   */
  recordOfflineCopy(input: {
    session: NewExerciseSession
    attempts: readonly CopyAttempt[]
    clientCopyId: string
    receivedAt: Date
  }): Promise<ExerciseSession | "duplicate">
  /**
   * Prend, pour la transaction courante, un verrou sur (élève, exercice) : un autre appel attend la fin de la transaction. À
   * appeler avant de relire recentCompletions pour décider de la pause (deux copies hors ligne en même temps).
   */
  lockRestartWindow(input: { studentId: number; exerciseId: number }): Promise<void>
  /** La copie hors ligne déjà enregistrée de l'élève sous cet identifiant. */
  findByClientCopyId(input: { studentId: number; clientCopyId: string }): Promise<ExerciseSession | null>
  /** UPDATE … WHERE status = 'started' : pose completed, score_percent et completed_at. → true */
  complete(input: { id: number; scorePercent: number; at: Date }): Promise<boolean>
}
