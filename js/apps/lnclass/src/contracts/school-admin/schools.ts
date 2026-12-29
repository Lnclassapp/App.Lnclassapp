import type { SchoolStaffRowModel } from "../teams/school-staff-members.ts"

export type LevelClassroomsRowModel = {
  key: string
  label: string
  levelSlug: string
  seriesSlug: string | null
  count: number
  lastClassroom: { publicId: string; name: string } | null
  open: boolean
}
/** « Établissement » de la direction. Ni le code de l'établissement ni son identifiant : l'écran ne les montre pas. */
export type DirectionSchoolModel = {
  name: string
  type: "public" | "private" | "mixed"
  status: string
  /** Le lien d'inscription des enseignants. */
  link: string
  rankNote: string | null
  /** « + » et « − » des classes sont offerts. */
  structureManageable: boolean
  levelClassrooms: LevelClassroomsRowModel[]
  staff: SchoolStaffRowModel[]
  byCodeCount: number
  codeCap: number
  /** Arrivée depuis moins de 7 jours, elle ne retire encore personne. */
  newcomer: boolean
}
