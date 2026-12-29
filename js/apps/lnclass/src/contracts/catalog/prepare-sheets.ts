import type { FillExercise, PaperExercise, SheetCard, SheetResults, SheetTargets } from "./sheets.ts"

/** Une feuille de la leçon et son cartouche. `note` : « À retenir » d'une notion, « Notions mobilisées » d'un sujet. */
export type PrepareSheetHeading = {
  courseSlug: string
  courseName: string
  materialName: string | null
  levelName: string | null
  sheet: Omit<SheetCard, "passed" | "questions" | "assigned"> & { note: string | null }
}
/** Les classes où assigner ; `scopeLabel` : le niveau de la leçon, dit quand il n'y en a aucune. */
export type PrepareSheetTargets = SheetTargets & { scopeLabel: string }

/** GET /courses/:course_slug/feuilles/:sheet : le sujet à lire. */
export type PrepareSheetModel = PrepareSheetHeading & {
  exercises: PaperExercise[]
  mode: "reading" | "teacher" | "team"
  targets: PrepareSheetTargets | null
  /** Pour l'élève : ce qu'il a fait de la feuille. */
  results: SheetResults | null
  /** Pour l'équipe : par exercice, le nombre d'élèves qui l'ont fait. */
  studentsDone: Record<string, number> | null
  /** « Ajouter aux Révisions » : une classe de la personne est du pilote. */
  studyRoomAvailable: boolean
}

/** GET /courses/:course_slug/feuilles/:sheet/remplir. `redo` : l'exercice à remettre à blanc. */
export type FillSheetModel = PrepareSheetHeading & { exercises: FillExercise[]; redo: string | null }
