import { z } from "zod"
import { sentText, someField } from "./some-field.ts"

/** Une classe archivée n'a pas de saisie : sa fenêtre dit de la restaurer d'abord. levelSlug : la page du niveau, où revient la direction. */
export type ClassroomSettingsModel =
  | { archived: true; levelSlug: string }
  | {
      levelSlug: string
      archived: false
      settings: {
        name: string
        prefix: string
        suffix: string
        suffixMax: number
        freeName: boolean
        maxStudents: number
        maxStudentsLimit: number
        headcount: number
      }
    }

export const ClassroomSettingsBody = someField(
  z.object({ suffix: sentText, max_students: z.union([z.string(), z.number()]).optional().catch(undefined) }),
)
