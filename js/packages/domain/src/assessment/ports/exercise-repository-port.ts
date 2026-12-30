import type { Exercise } from "../entities/exercise.ts"

/**
 * Levée par create et update quand une question cite une image qu'elle ne peut pas prendre (déjà à une autre question, citée
 * deux fois, inconnue ou purgée) : la transaction s'annule, le use case la rend en « invalid ».
 */
export class ImageUnavailable extends Error {
  override readonly name = "ImageUnavailable"
}

/** Levée par create quand la notion de l'exercice n'est pas de sa leçon (course_id). */
export class EssentialOutsideCourse extends Error {
  override readonly name = "EssentialOutsideCourse"
}

/** Les méthodes sans autre retour rendent true, comme en Ruby. */
export interface ExerciseRepositoryPort {
  /** Avec questions, propositions et parentsPublished. */
  findByPublicId(input: { publicId: string }): Promise<Exercise | null>
  /** Même hydratation, par id (la session ne connaît que exercise_id). */
  find(input: { id: number }): Promise<Exercise | null>
  /**
   * Les exercices d'une leçon (tout statut), questions et propositions comprises : ceux de notion dans l'ordre des notions,
   * puis ceux de toute la leçon, chacun par position.
   */
  forCourse(input: { courseId: number }): Promise<Exercise[]>
  /**
   * Exercice, questions, propositions et images. course_id vient de la notion si elle est donnée (sinon il est requis :
   * exercice de toute la leçon). Lève ImageUnavailable, EssentialOutsideCourse.
   */
  create(input: { exercise: Exercise }): Promise<Exercise>
  /** replaceQuestions : remplace questions et propositions (interdit dès qu'une session existe). Lève ImageUnavailable. */
  update(input: { exercise: Exercise; replaceQuestions: boolean }): Promise<Exercise>
  /** Verrouille la ligne de l'exercice jusqu'à la fin de la transaction en cours. */
  lock(input: { id: number }): Promise<boolean>
  /**
   * Écrit titre, sujet et indice, puis, par identifiant et sans en créer ni en retirer, le texte des questions et de leurs
   * propositions et leur drapeau correct. Ni tentative ni session n'est touchée.
   */
  correctText(input: { exercise: Exercise }): Promise<boolean>
  /** Pose published_at ou archived_at. */
  transition(input: { id: number; to: "published" | "archived"; at: Date }): Promise<boolean>
  hasSessions(input: { exerciseId: number }): Promise<boolean>
  /** Clés de doublon de l'import, pour les fiches données ou toutes : « <essential_id>|<NaturalKey.normalize(titre)> ». */
  existingKeys(input?: { essentialIds?: readonly number[] | null }): Promise<Set<string>>
  /** Prochaine position libre dans la leçon de chaque fiche, par essential_id. */
  nextPositions(input: { essentialIds: readonly number[] }): Promise<Map<number, number>>
  /**
   * Publication en cascade : public_id des exercices brouillon sous les fiches publiées d'un cours (courseId) ou sous une
   * fiche (essentialId), dans l'ordre des fiches puis des exercices.
   */
  draftPublicIds(input: { courseId?: number | null; essentialId?: number | null }): Promise<string[]>
}
