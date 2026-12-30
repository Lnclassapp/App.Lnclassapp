import type { Moment } from "#i18n/index.ts"
import type { ArchivedStaffRow } from "./school-staff-restorations.ts"

export type SchoolStaffRowModel = {
  publicId: string
  name: string
  position: "head" | "deputy" | "educator" | "secretary"
  joinedVia: "code" | "invitation"
  joinedAt: Moment
  isViewer: boolean
  removable: boolean
}
/** Les blocs « Direction » et « Directions retirées » de la fiche d'un établissement. */
export type SchoolStaffBlockModel = {
  staff: SchoolStaffRowModel[]
  byCodeCount: number
  codeCap: number
  archived: ArchivedStaffRow[]
  canRestore: boolean
  /** « Changer la fonction » dans le menu de chaque ligne. */
  canChangePosition: boolean
}
