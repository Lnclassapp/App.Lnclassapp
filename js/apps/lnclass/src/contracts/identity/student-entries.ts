import { z } from "zod"
import { someField } from "#contracts/teams/some-field.ts"
import type { EntryErrors, KnownAccountsModel } from "./sessions.ts"

/** L'entrée des élèves (/student, et /c/<jeton> pour un visiteur). preview : la classe du lien ; sans elle, pas de linkToken. */
export type StudentEntryModel = {
  stage: "known" | "contact" | "pin" | "new_account"
  contact: string | null
  known: KnownAccountsModel | null
  linkToken: string | null
  preview: { classroomName: string; schoolName: string } | null
  errors: EntryErrors
}

const fields = z.object({
  contact: z.string().optional(),
  pin: z.string().optional(),
  link_token: z.string().optional(),
  device_account: z.string().optional(),
})
export const StudentEntryBody = someField(fields)
export const SentStudentEntry = fields
export type SentStudentEntry = z.infer<typeof fields>
