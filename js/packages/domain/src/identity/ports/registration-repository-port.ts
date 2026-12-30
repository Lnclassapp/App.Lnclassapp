import type { Result } from "../../shared/result.ts"
import type { User } from "../entities/user.ts"

/** Création des comptes, dans la transaction du use case. Un numéro pris rend conflict { contact: ["taken"] }. */
export interface RegistrationRepositoryPort {
  /** user : un User sans id */
  createStudent(input: { user: User; pin: string }): Promise<Result<User>>
  /**
   * Crée aussi la ligne teacher_profiles, avec sa voie d'arrivée (joinedVia ∈ ArrivalChannel.ALL).
   * Ses matières s'écrivent par établissement (TeacherMaterialRepositoryPort, ADR-0103).
   */
  createTeacher(input: { user: User; pin: string; joinedVia: string }): Promise<Result<User>>
  /** Direction inscrite avec le code d'établissement ; son rattachement est écrit à part (StaffRepositoryPort.attachByCode). */
  createSchoolAdmin(input: { user: User; pin: string }): Promise<Result<User>>
  /** Pose aussi accepted_at et accepted_user_id sur l'invitation. */
  createFromInvitation(input: { user: User; pin: string; invitationId: number; at: Date }): Promise<Result<User>>
}
