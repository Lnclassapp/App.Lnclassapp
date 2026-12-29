import { z } from "zod"
import type { Moment } from "#i18n/index.ts"
import type { ClassroomGroupModel } from "./classroom-archivals.ts"
import type { SchoolCodeModel } from "./school-codes.ts"
import type { SchoolStaffBlockModel } from "./school-staff-members.ts"
import { sentText, someField } from "./some-field.ts"

type Option = { publicId: string; name: string }
type Material = { name: string; category: string }

export const SCHOOL_FILTERS = ["search", "drena", "school_type", "cycle", "status"] as const
/** Réservés à « admin » et « field ». */
export const CRM_FILTERS = ["stage", "owner"] as const
/** Les valeurs de l'adresse, telles quelles (« me » reste « me »). */
export type SchoolFiltersModel = Partial<Record<(typeof SCHOOL_FILTERS)[number] | (typeof CRM_FILTERS)[number], string>>

/** Jamais le code d'établissement (IE-21). */
export type SchoolRowModel = {
  publicId: string
  name: string
  sigle: string | null
  drenaName: string
  schoolType: string
  cycle: string
  status: string
  classroomsCount: number
  teachersCount: number
  /** null pour un membre « content ». */
  crm: { stage: string; ownerName: string | null } | null
}
/** GET /teams/schools */
export type SchoolsModel = {
  filters: SchoolFiltersModel
  canManageCrm: boolean
  canRegenerateCodes: boolean
  drenas: Option[]
  /** Les membres à qui l'on confie une école ; vide pour « content ». */
  owners: Option[]
  schools: SchoolRowModel[]
  totalCount: number
  page: number
  pages: number
  schoolYear: string
}

export type JoinRequestModel = { publicId: string; name: string; contact: string | null; materials: Material[]; createdAt: Moment }
export type SchoolTeacherModel = {
  name: string
  materials: Material[]
  primary: boolean
  joinedVia: string | null
  referrerName: string | null
}
type LevelClassroomsRowModel = {
  key: string
  label: string
  count: number
  open: boolean
  levelSlug: string
  seriesSlug: string | null
  lastClassroom: { publicId: string; name: string } | null
}
export type SchoolHeaderModel = Omit<SchoolRowModel, "classroomsCount" | "teachersCount" | "crm"> & {
  nationalCode: string | null
  code: SchoolCodeModel
  canRegenerateCodes: boolean
}
/** GET /teams/schools/:public_id */
export type SchoolModel = {
  school: SchoolHeaderModel
  schoolYear: string
  classroomsCount: number
  levelClassrooms: LevelClassroomsRowModel[]
  levels: ClassroomGroupModel[]
  archivesShown: boolean
  staff: SchoolStaffBlockModel
  joinRequests: JoinRequestModel[]
  teachers: SchoolTeacherModel[]
  /** Le bloc « Suivi ». */
  canManageCrm: boolean
}

export type SchoolValues = {
  drena_public_id: string
  name: string
  sigle: string
  school_type: string
  status: string
  cycle: string
  national_code: string
}
/** GET /teams/schools/:public_id/edit */
export type EditSchoolModel = { publicId: string; values: SchoolValues; drenas: Option[] }
/** GET /teams/schools/:public_id/deactivation, …/deletion */
export type SchoolConfirmationModel = { publicId: string; name: string }

export const SchoolBody = someField(
  z.object({
    drena_public_id: sentText,
    name: sentText,
    sigle: sentText,
    school_type: sentText,
    status: sentText,
    cycle: sentText,
    national_code: sentText,
  }),
)
