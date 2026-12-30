import { z } from "zod"
import { PracticeBody } from "./practice-checks.ts"
import type { RevisionLessonModel } from "./revision-sheets.ts"

/** GET /r/:short_path et GET /:short_path : la fiche d'une seule notion, sans compte. */
export type RevisionCampaignModel = {
  /** L'adresse courte : /r/<shortPath>/corriger, /groupe… */
  shortPath: string
  notionName: string | null
  courseName: string | null
  levelName: string | null
  sheet: RevisionLessonModel | null
  /** Le jeton d'essai, à renvoyer avec « Vérifier » ; null pour une visite qui ne se mesure pas. */
  revisionAttempt: string | null
}
/** GET /r/:short_path/imprimer ; groupUrl : l'adresse complète, lisible sur le papier. */
export type RevisionPrintModel = { notionName: string | null; sheet: RevisionLessonModel; groupUrl: string }

const token = z.unknown().optional()
/** POST /r/:short_path/commencer */
export const RevisionStartBody = z.object({ revision_attempt: token })
/** POST /r/:short_path/corriger ; la réponse est une `PracticeReply`. */
export const RevisionCheckBody = PracticeBody.extend({ revision_attempt: token })
/** POST /r/:short_path/contact ; un numéro d'une autre forme est refusé sous son champ (422). */
export const RevisionContactBody = z.object({ phone: z.unknown().optional(), revision_contact: token })
