import { z } from "zod"
import type { ClassroomLinkModel } from "./classroom-links.ts"

/** counts null : pas de droit de suivi, donc ni lien, ni nombres, ni retard. */
export type ClassroomAssignmentRow = {
  publicId: string
  exerciseTitle: string
  exerciseType: string
  materialName: string
  materialSlug: string
  dueOn: string | null
  counts: { done: number; pending: number } | null
}
/** assignedCount 0 : aucun état à droite. */
export type ClassroomStudentRow = {
  publicId: string
  displayName: string
  photoUrl: string | null
  lateCount: number
  assignedCount: number
}
/** Une fiche à revoir ; aussi sur l'accueil d'un cours de la classe et chez la direction. */
export type ClassroomGap = { essentialSlug: string; essentialName: string; courseSlug: string; pendingCount: number }

export type RosterBadge = "bronze" | "silver" | "gold" | "diamond" | "none"
export type ClassroomRoster = {
  /** Les élèves du filtre qui répondent à la recherche. */
  students: ClassroomStudentRow[]
  search: string
  badge: RosterBadge | null
  state: "late" | "up_to_date" | null
  /** Toute la classe ; les deux premiers null sans exercice assigné. */
  lateTotal: number | null
  upToDateTotal: number | null
  notYetTotal: number
  newCount: number
}

/** GET /classrooms/:public_id. */
export type ClassroomModel = {
  publicId: string
  name: string
  backHref: string
  /** Le sigle, sinon le nom. */
  schoolLabel: string
  schoolYear: string
  studentsCount: number
  /** Les jours de l'enseignant (1 = lundi) ; [] pas encore renseignés ; null pour l'équipe. */
  sessionDays: number[] | null
  /** null : la personne ne peut pas voir le lien. */
  link: ClassroomLinkModel | null
  noMaterial: boolean
  /** La date du serveur, d'où se comptent les retards. */
  today: string
  assignments: ClassroomAssignmentRow[]
  gaps: ClassroomGap[]
  /** null : pas de droit sur la liste nominative, ou classe sans élève. */
  roster: ClassroomRoster | null
}

export const ClassroomQueryParams = z.object({
  q: z.string().default(""),
  badge: z.string().default(""),
  state: z.string().default(""),
})
