import type { TeacherDeparture } from "../entities/teacher-departure.ts"

/** Retraits d'enseignants (teacher_school_departures) : inscrire, lire l'ouvert, fermer à la réintégration (ADR-0071). */
export interface TeacherDepartureRepositoryPort {
  /** L'index unique partiel refuse un second départ ouvert pour le même couple (l'appelant l'a vérifié). */
  record(input: { teacherId: number; schoolId: number; detachedById: number; at: Date }): Promise<TeacherDeparture>
  openFor(input: { teacherId: number; schoolId: number }): Promise<TeacherDeparture | null>
  /** Clôt un départ encore ouvert ; un départ déjà clos ne change pas. */
  close(input: { id: number; reinstatedById: number; at: Date }): Promise<void>
}
