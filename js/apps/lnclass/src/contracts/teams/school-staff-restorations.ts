import type { Moment } from "#i18n/index.ts"

export type ArchivedStaffRow = {
  publicId: string
  name: string
  gender: "male" | "female"
  archivedByName: string
  archivedAt: Moment
  deletionDueAt: Moment
}
