/** Les adresses de Rails que le serveur emploie lui-même (HOME_ROUTES, new_session_path…). */
export const SIGN_IN_PATH = "/login"
export const SECOND_FACTOR_PATH = "/identity/second-factor/new"
export const SECOND_FACTOR_ENROLLMENT_PATH = "/identity/second-factor/enrollment/new"

/** Entities::Identity::HomeDestination → adresse de l'accueil. */
export const HOME_PATHS = {
  student_home: "/students",
  teacher_home: "/teachers",
  teacher_classrooms: "/teachers/classrooms",
  team_home: "/teams",
  school_admin_classrooms: "/school-admin/classrooms",
  pending_account: "/account/pending",
} as const
