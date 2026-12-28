/** Matières d'un enseignant dans un établissement, clé du rattachement teacher_schools (ADR-0094 §10, 0103). */
export interface TeacherMaterialRepositoryPort {
  /** Ordre d'ajout ; [] sans liste dans cet établissement. */
  materialIdsFor(input: { teacherId: number; schoolId: number }): Promise<number[]>
  /**
   * Remplace TOUTE la liste (déjà bornée par TeacherMaterials), dans la transaction de l'appelant ; les matières gardées
   * conservent leur rang, les nouvelles suivent dans l'ordre donné. Verrouille le rattachement (teacherId, schoolId) :
   * deux remplacements simultanés se suivent. → false sans rattachement, rien n'est écrit
   */
  replace(input: { teacherId: number; schoolId: number; materialIds: readonly number[]; at: Date }): Promise<boolean>
  /**
   * Un nouveau rattachement reçoit une liste : celle déjà connue pour cet établissement (un retour), sinon celle de
   * fromSchoolId, sinon sa dernière liste écrite. Rien à copier : rien n'est écrit. → true
   */
  inherit(input: { teacherId: number; schoolId: number; fromSchoolId: number | null; at: Date }): Promise<boolean>
}
