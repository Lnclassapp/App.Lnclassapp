import type { Moment } from "#i18n/index.ts"

/** Le bloc « Code d'établissement » de l'en-tête de la fiche, vu de l'équipe seule. */
export type SchoolCodeModel = {
  /** Tel qu'on le lit : « K7M-4QZ ». */
  schoolCode: string | null
  /** L'adresse complète de /i/<jeton>. */
  inviteUrl: string
  /** null : le code n'a jamais changé. */
  rotatedAt: Moment | null
}
