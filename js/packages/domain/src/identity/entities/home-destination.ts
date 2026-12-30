import type { Membership } from "../../classroom/entities/membership.ts"
import type { Actor } from "./actor.ts"

const ALL = ["student_home", "teacher_home", "teacher_classrooms", "team_home", "school_admin_classrooms", "pending_account"] as const

export type HomeDestinationName = (typeof ALL)[number]

function teacher(primarySchoolId: number | null, onboarded: boolean): HomeDestinationName {
  if (primarySchoolId === null) return "pending_account"
  return onboarded ? "teacher_home" : "teacher_classrooms"
}

// « Travail des élèves » (UDR-0052) ; sans établissement, ReadOwnSchoolPolicy refuserait la page : l'écran d'attente.
const schoolAdmin = (actor: Actor): HomeDestinationName => (actor.schoolId === null ? "pending_account" : "school_admin_classrooms")

export const HomeDestination = {
  ALL,

  /** primarySchoolId : école principale de l'enseignant (teacher_schools), null sinon. */
  for(input: { actor: Actor; primarySchoolId: number | null; onboarded: boolean }): HomeDestinationName {
    switch (input.actor.role) {
      case "student":
        return "student_home"
      case "teacher":
        return teacher(input.primarySchoolId, input.onboarded)
      case "team":
        return "team_home"
      default:
        return schoolAdmin(input.actor)
    }
  },

  /**
   * ADR-0085 §4.3 : l'élève a une classe principale active. Sans elle, son accueil propose « Choisis ta classe » ; il n'y a
   * plus d'écran d'attente pour l'élève, qui y trouvait le code de classe.
   */
  isEnrolled: (membership: Pick<Membership, "isActive" | "isClassroomActive"> | null): boolean =>
    membership?.isActive === true && membership.isClassroomActive,
}
