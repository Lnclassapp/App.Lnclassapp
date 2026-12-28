import { baseUrl } from "#server/http/client.ts"
import type { AppContext } from "#server/http/env.ts"

/** Le lien que l'élève envoie à son enseignant, sans jeton de parrainage (ADR-0089 §4.3). */
export const teacherSignupUrl = (c: AppContext): string => `${baseUrl(c)}/teacher-signup`
