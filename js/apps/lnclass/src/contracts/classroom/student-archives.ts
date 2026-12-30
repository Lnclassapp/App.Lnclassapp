/** Une classe et sa période. leftOn null : pas quittée ; isCurrent : non quittée et encore active. */
export type ArchivedClassroom = {
  name: string
  levelName: string
  schoolName: string
  schoolYear: string
  joinedOn: string
  leftOn: string | null
  isCurrent: boolean
}
/** Un exercice terminé. medal null : une copie vide ou presque vide. */
export type ArchivedResult = {
  exerciseTitle: string
  materialName: string
  materialSlug: string
  scorePercent: number
  completedOn: string
  medal: "bronze" | "silver" | "gold" | "diamond" | null
}

/** GET /students/archive, du plus récent au plus ancien. today : la date du serveur ; completedCount : le vrai total, au-delà de la liste. */
export type StudentArchiveModel = {
  today: string
  completedCount: number
  results: ArchivedResult[]
  classrooms: ArchivedClassroom[]
}
