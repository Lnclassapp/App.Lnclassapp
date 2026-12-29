import type { FormErrors } from "../classroom/class-picker.ts"

/** Un lien d'invitation ouvert par un enseignant connecté. L'envoi refusé rend l'état qui dit pourquoi, en 422. */
export type TeacherSchoolJoinModel = { token: string; errors: FormErrors } & (
  | {
      stage: "confirm"
      schoolName: string
      drenaName: string
      /** Le nom du collègue, ou qui invite. */
      inviter: string | null
      channel: "direction" | "team" | "colleague"
    }
  | { stage: "already"; schoolName: string; schoolPublicId: string }
  | { stage: "limit" | "sponsor" | "invalid" }
)
